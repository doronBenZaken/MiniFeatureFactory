import type { Mastra } from '@mastra/core/mastra';
import { STARTER_APPS } from '../config';
import { FeatureSpec } from '../schemas/handoffs';
import type { FactoryResult } from '../schemas/result';
import {
  ROLES,
  ROLE_NAMES,
  type AgentState,
  type AppState,
  type ChatMessage,
  type ChatRequest,
  type DecisionRequest,
  type OfficeSnapshot,
  type RunState,
} from './protocol';
import { CHAT_AGENTS, JOINS, STAGES } from './roster';

const MAX_MESSAGES = 200;
const WORKFLOW = 'featureFactoryWorkflow';
const GATE = 'spec-approval-gate';

/** The two parts of a workflow stream event that the office reads. */
interface StepEvent {
  type: string;
  payload?: unknown;
}

/**
 * Turns feature-factory runs into who is doing what in the office, and your chat into runs.
 * It holds no truth of its own: runs live in Mastra's storage, and restore() picks up the
 * ones still waiting for you after a restart.
 */
export class Office {
  private readonly runs = new Map<string, RunState>();
  private messages: ChatMessage[] = [];
  private readonly listeners = new Set<(snapshot: OfficeSnapshot) => void>();
  private restored?: Promise<void>;
  private nextId = 1;

  constructor(private readonly mastra: Mastra) {}

  snapshot(): OfficeSnapshot {
    return structuredClone({
      apps: STARTER_APPS.map((id) => this.appState(id)),
      messages: this.messages,
    });
  }

  subscribe(listener: (snapshot: OfficeSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Brings back runs that were waiting for approval when the server last stopped. */
  restore(): Promise<void> {
    this.restored ??= this.loadWaitingRuns().catch((error: unknown) => {
      this.restored = undefined;
      throw error;
    });
    return this.restored;
  }

  async chat({ app, to, text }: ChatRequest): Promise<void> {
    this.say({ app, from: 'you', to, text });
    if (to) return this.talkTo(app, to, text);

    const run = this.runs.get(app);
    const verdict = /^\s*(approve|reject)\b[\s:,.-]*(.*)$/is.exec(text);
    if (verdict) {
      if (run?.status !== 'waiting') return this.say({ app, from: 'office', text: 'There is no spec waiting for you.' });
      const decision = verdict[1]!.toLowerCase() as DecisionRequest['decision'];
      return this.decide({ app, runId: run.id, decision, notes: verdict[2]?.trim() || undefined });
    }
    // Only while a spec waits: otherwise "edit ..." is the start of a feature request.
    const edit = run?.status === 'waiting' ? /^\s*edit\b[\s:,.-]*(.*)$/is.exec(text) : null;
    if (run && edit) {
      const notes = edit[1]?.trim();
      if (!notes) return this.say({ app, from: 'office', text: 'Say what to change, for example "edit: leave out sorting".' });
      return this.decide({ app, runId: run.id, decision: 'edit', notes });
    }
    if (/\?\s*$/.test(text) || /^\s*status\b/i.test(text)) {
      return this.say({ app, from: 'office', text: this.describe(app) });
    }
    if (run?.status === 'waiting') {
      return this.say({ app, from: 'office', text: `The spec for "${run.request}" is waiting for you. Reply "approve", "reject", or "edit:" and what to change.` });
    }
    if (run?.status === 'running') {
      return this.say({
        app,
        from: 'office',
        text: `The team is busy with "${run.request}". Send this again when they finish.`,
      });
    }
    if (text.trim().length < 10) {
      return this.say({ app, from: 'office', text: 'Describe the feature in a sentence and the team will start on it.' });
    }
    return this.start(app, text.trim());
  }

  async decide({ app, runId, decision, notes }: DecisionRequest): Promise<void> {
    const run = this.runs.get(app);
    if (run?.id !== runId || run.status !== 'waiting') {
      return this.say({ app, from: 'office', text: 'That spec is no longer waiting for a decision.' });
    }
    run.status = 'running';
    for (const stage of run.stages) {
      if (stage.id === GATE) stage.status = decision === 'edit' ? 'pending' : 'done';
      else if (stage.id === 'product' && decision === 'edit') stage.status = 'active';
    }
    // An edited spec gets a new card, so answer the newest one.
    const card = this.messages.filter((message) => message.spec?.runId === runId).at(-1)?.spec;
    if (card) card.decision = decision;
    this.changed();
    await this.follow(app, run, async () => {
      const handle = await this.workflow().createRun({ runId });
      return handle.resumeStream({ step: GATE, resumeData: { decision, notes } });
    });
  }

  private workflow() {
    return this.mastra.getWorkflow(WORKFLOW);
  }

  private async start(app: string, request: string): Promise<void> {
    const run = newRun(crypto.randomUUID(), request);
    this.runs.set(app, run);
    this.changed();
    await this.follow(app, run, async () => {
      const handle = await this.workflow().createRun({ runId: run.id });
      return handle.stream({ inputData: { app, request } });
    });
  }

  /** Reads the workflow's own events and moves the team along with them. */
  private async follow(
    app: string,
    run: RunState,
    open: () => Promise<{ fullStream: AsyncIterable<StepEvent>; result: Promise<{ status: string } | undefined> }>,
  ): Promise<void> {
    try {
      const stream = await open();
      for await (const event of stream.fullStream) this.onStep(app, run, event);
      const result = (await stream.result) as { status: string; result?: FactoryResult; error?: unknown } | undefined;
      this.onEnd(app, run, result);
    } catch (error) {
      this.fail(app, run, error);
    }
  }

  private onStep(app: string, run: RunState, event: StepEvent): void {
    const payload = event.payload as { id?: string; status?: string; suspendPayload?: unknown } | undefined;
    const stage = run.stages.find((candidate) => candidate.id === payload?.id);
    if (!stage) return;
    // The gate starts again when it is resumed, but by then you have already decided.
    if (event.type === 'workflow-step-start' && stage.id === GATE) return;
    if (event.type === 'workflow-step-start') stage.status = 'active';
    else if (event.type === 'workflow-step-result') stage.status = payload?.status === 'failed' ? 'failed' : 'done';
    else if (event.type === 'workflow-step-suspended') this.askForApproval(app, run, payload?.suspendPayload);
    else return;
    this.changed();
  }

  private askForApproval(app: string, run: RunState, payload: unknown): void {
    run.status = 'waiting';
    for (const stage of run.stages) {
      if (stage.id === GATE) stage.status = 'waiting';
      else if (stage.id === 'product') stage.status = 'done';
    }
    const spec = FeatureSpec.safeParse((payload as { spec?: unknown } | undefined)?.spec);
    if (!spec.success) return this.say({ app, from: 'product', text: 'The spec is ready. Reply "approve" or "reject".' });
    this.say({
      app,
      from: 'product',
      text: ['The spec is ready for you. Approve or reject it, or reply "edit:" and what to change.', ...spec.data.risks].join(' '),
      spec: {
        runId: run.id,
        title: spec.data.title,
        criteria: spec.data.acceptanceCriteria.map((ac) => `${ac.id}: given ${ac.given}, when ${ac.when}, then ${ac.then}`),
      },
    });
  }

  private onEnd(app: string, run: RunState, end: { status: string; result?: FactoryResult; error?: unknown } | undefined): void {
    if (end?.status === 'suspended') return;
    if (end?.status !== 'success' || !end.result) return this.fail(app, run, end?.error);
    const { outcome, checks, codeChange, notes, pullRequestUrl } = end.result;
    for (const stage of run.stages) if (stage.status !== 'done') stage.status = 'skipped';
    if (outcome === 'rejected') {
      run.status = 'rejected';
      return this.say({ app, from: 'product', text: 'Understood, the spec is dropped. Send a new request when you want one.' });
    }
    if (codeChange) this.say({ app, from: 'coder', text: codeChange.summary });
    if (!checks) return this.fail(app, run, 'The run ended without check results.');
    const { passed, failed } = checks.tests.report;
    const word = (ok: boolean) => (ok ? 'passed' : 'failed');
    run.status = checks.ok ? 'done' : 'failed';
    const stage = run.stages.find(({ id }) => id === 'run-checks');
    if (stage && !checks.ok) stage.status = 'failed';
    this.say({
      app,
      from: 'testing',
      text: `Typecheck ${word(checks.typecheck.ok)}, lint ${word(checks.lint.ok)}, ${passed} tests passed and ${failed.length} failed.`,
    });
    const next = pullRequestUrl ? `The draft pull request is ready for your review: ${pullRequestUrl}` : notes;
    if (next) this.say({ app, from: 'coder', text: next });
  }

  private fail(app: string, run: RunState, error: unknown): void {
    run.status = 'failed';
    const stage = run.stages.find((candidate) => candidate.status !== 'done') ?? run.stages.at(-1);
    if (stage) stage.status = 'failed';
    // Mastra hands a failed run's error over as a plain object, not an Error.
    const { message } = (error ?? {}) as { message?: string };
    const reason = message ?? (error ? String(error) : 'No reason was given.');
    this.say({ app, from: 'office', text: `The run stopped at "${stage?.label}". ${reason}` });
  }

  private async talkTo(app: string, role: NonNullable<ChatRequest['to']>, text: string): Promise<void> {
    if (!(role in CHAT_AGENTS)) {
      return this.say({ app, from: role, text: `I'm on the team but not built yet. ${JOINS[role]}.` });
    }
    if (!process.env.ANTHROPIC_API_KEY) {
      return this.say({
        app,
        from: 'office',
        text: `${ROLE_NAMES[role]} needs ANTHROPIC_API_KEY in .env to talk. ${this.describe(app)}`,
      });
    }
    try {
      const agent = this.mastra.getAgent(CHAT_AGENTS[role as keyof typeof CHAT_AGENTS]);
      const reply = await agent.generate([
        { role: 'system', content: `You are chatting with the person who runs the office. You work on the ${app} app. ${this.describe(app)} Answer in a few plain sentences. You cannot change files from this chat.` },
        ...this.history(app, role),
        { role: 'user', content: text },
      ]);
      this.say({ app, from: role, text: reply.text });
    } catch (error) {
      this.say({ app, from: 'office', text: `${ROLE_NAMES[role]} could not answer. ${error instanceof Error ? error.message : String(error)}` });
    }
  }

  /** The last few turns between you and one agent, without the message being answered now. */
  private history(app: string, role: NonNullable<ChatRequest['to']>) {
    return this.messages
      .filter((message) => message.app === app && ((message.from === 'you' && message.to === role) || message.from === role))
      .slice(0, -1)
      .slice(-8)
      .map((message) =>
        message.from === 'you'
          ? { role: 'user' as const, content: message.text }
          : { role: 'assistant' as const, content: message.text },
      );
  }

  private describe(app: string): string {
    const run = this.runs.get(app);
    if (!run) return 'The team is on a break. Send a feature request to call them in.';
    if (run.status === 'waiting') return `The spec for "${run.request}" is waiting for your approval.`;
    if (run.status === 'running') {
      const stage = STAGES.find(({ id }) => run.stages.some((s) => s.id === id && s.status === 'active'));
      return `The team is on "${run.request}". Now: ${stage?.activity ?? 'getting started'}.`;
    }
    return `The last run, "${run.request}", ended as ${run.status}.`;
  }

  private appState(id: string): AppState {
    const run = this.runs.get(id);
    return {
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1),
      run,
      agents: ROLES.map((role) => agentState(role, run)),
    };
  }

  private async loadWaitingRuns(): Promise<void> {
    const { runs } = await this.workflow().listWorkflowRuns({ status: 'suspended' });
    // Newest first, and one run per office.
    for (const { runId, snapshot } of [...runs].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))) {
      const state = typeof snapshot === 'string' ? (JSON.parse(snapshot) as typeof snapshot) : snapshot;
      if (typeof state === 'string') continue;
      const context = state.context as Record<string, { suspendPayload?: unknown } | undefined>;
      const input = context.input as { app?: string; request?: string } | undefined;
      if (!input?.app || !input.request || this.runs.has(input.app)) continue;
      if (!(STARTER_APPS as readonly string[]).includes(input.app)) continue;
      const run = newRun(runId, input.request);
      this.runs.set(input.app, run);
      this.askForApproval(input.app, run, context[GATE]?.suspendPayload);
    }
  }

  private say(message: Omit<ChatMessage, 'id' | 'at'>): void {
    this.messages = [...this.messages, { ...message, id: String(this.nextId++), at: Date.now() }].slice(-MAX_MESSAGES);
    this.changed();
  }

  private changed(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}

function newRun(id: string, request: string): RunState {
  return {
    id,
    request,
    status: 'running',
    stages: STAGES.map(({ id, label, role }) => ({ id, label, role, status: 'pending' })),
  };
}

/** One agent's state follows from the run: its active stage, a later one, or nothing left to do. */
export function agentState(role: AgentState['role'], run: RunState | undefined): AgentState {
  const joins = JOINS[role];
  if (joins) return { role, status: 'idle', activity: 'On a break', joins };
  const mine = run?.stages.filter((stage) => stage.role === role) ?? [];
  const activity = (id: string) => STAGES.find((stage) => stage.id === id)?.activity ?? '';
  const live = run?.status === 'running' || run?.status === 'waiting';
  const failed = mine.find((stage) => stage.status === 'failed');
  if (failed) return { role, status: 'blocked', activity: `Stuck on: ${failed.label}` };
  const now = mine.find((stage) => stage.status === 'active' || stage.status === 'waiting');
  if (live && now) return { role, status: now.status === 'waiting' ? 'waiting' : 'working', activity: activity(now.id) };
  if (live && mine.some((stage) => stage.status === 'pending')) return { role, status: 'ready', activity: 'Ready at the desk' };
  return { role, status: 'idle', activity: 'On a break' };
}
