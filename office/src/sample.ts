import {
  ROLES,
  ROLE_NAMES,
  type AgentState,
  type AppState,
  type ChatMessage,
  type ChatRequest,
  type DecisionRequest,
  type OfficeSnapshot,
  type Role,
  type RunState,
} from '../../src/mastra/office/protocol';
import type { Connection, OfficeSource } from './source';

/**
 * A scripted office for looking around without a server: three sample apps and the full
 * six-person team from the README's M3. Nothing here calls a model or changes a file.
 */

const STEP_MS = 13_000;

const STAGES: readonly { id: string; label: string; role: Role; activity: string; done: string }[] = [
  { id: 'spec', label: 'Spec', role: 'product', activity: 'Writing the spec', done: '' },
  { id: 'approval', label: 'You', role: 'product', activity: 'Waiting for your approval', done: '' },
  { id: 'design', label: 'Design', role: 'ux', activity: 'Sketching the screens', done: 'Screens are ready. I kept it to one new control and an empty state.' },
  { id: 'tests', label: 'Tests', role: 'testing', activity: 'Writing failing tests', done: 'I wrote one test per criterion. They all fail, as they should at this point.' },
  { id: 'code', label: 'Code', role: 'coder', activity: 'Making the tests pass', done: 'All tests pass now. Over to review.' },
  { id: 'review', label: 'Review', role: 'reviewer', activity: 'Reading the diff', done: 'The change is small and matches the spec. Approved.' },
  { id: 'checks', label: 'Checks', role: 'testing', activity: 'Running typecheck, lint and tests', done: 'Typecheck, lint and tests all pass.' },
  { id: 'docs', label: 'Docs', role: 'docs', activity: 'Updating the docs', done: 'README and changelog now describe the new behaviour.' },
];

const REQUESTS: Record<string, { request: string; criteria: string[] }[]> = {
  todo: [
    {
      request: 'Add due dates and sort by them',
      criteria: ['AC-1: a todo can have a due date', 'AC-2: todos sort by due date, undated last', 'AC-3: overdue todos are marked'],
    },
    {
      request: 'Let me undo a deleted todo',
      criteria: ['AC-1: deleting shows an undo button', 'AC-2: undo puts the todo back in its place'],
    },
  ],
  recipes: [
    {
      request: 'Scale ingredients by servings',
      criteria: ['AC-1: changing servings updates every amount', 'AC-2: amounts round to a sensible fraction', 'AC-3: the original serving count can be restored'],
    },
  ],
  expenses: [],
};

export class SampleSource implements OfficeSource {
  readonly sample = true;
  private readonly runs = new Map<string, RunState & { criteria: string[] }>();
  private messages: ChatMessage[] = [];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private emit: (snapshot: OfficeSnapshot) => void = () => {};
  private nextId = 1;

  start(onSnapshot: (snapshot: OfficeSnapshot) => void, onConnection: (state: Connection) => void): () => void {
    this.emit = onSnapshot;
    this.runs.clear();
    this.messages = [];
    this.open('todo', REQUESTS.todo![0]!, 4);
    this.open('recipes', REQUESTS.recipes![0]!, 1);
    onConnection('live');
    this.changed();
    return () => {
      for (const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
      this.emit = () => {};
    };
  }

  async chat({ app, to, text }: ChatRequest): Promise<void> {
    this.say(app, 'you', text, { to });
    const run = this.runs.get(app);
    this.later(700, () => {
      if (to) return this.say(app, to, `${this.describe(app)} I'm a sample here. In the live office my answers come from Claude.`);
      const verdict = /^\s*(approve|reject)\b/i.exec(text)?.[1]?.toLowerCase() as DecisionRequest['decision'] | undefined;
      if (verdict && run?.status === 'waiting') return void this.decide({ app, runId: run.id, decision: verdict });
      if (/\?\s*$/.test(text) || /^\s*status\b/i.test(text)) return this.say(app, 'office', this.describe(app));
      if (run && (run.status === 'running' || run.status === 'waiting')) return this.say(app, 'office', `The team is busy with "${run.request}". Send this again when they finish.`);
      this.open(app, { request: text, criteria: ['AC-1: the feature works as you described', 'AC-2: nothing else in the app changes'] }, 0);
      this.changed();
    });
  }

  async decide({ app, runId, decision }: DecisionRequest): Promise<void> {
    const run = this.runs.get(app);
    if (run?.id !== runId || run.status !== 'waiting') return;
    const card = this.messages.find((message) => message.spec?.runId === runId)?.spec;
    if (card) card.decision = decision;
    if (decision === 'reject') {
      run.status = 'rejected';
      run.stages.forEach((stage) => (stage.status = stage.status === 'done' ? 'done' : 'skipped'));
      return this.say(app, 'product', 'Understood, the spec is dropped. Send a new request when you want one.');
    }
    run.status = 'running';
    this.enter(app, run, 2);
    this.changed();
  }

  private open(app: string, { request, criteria }: { request: string; criteria: string[] }, at: number): void {
    const run = {
      id: `sample-${this.nextId++}`,
      request,
      criteria,
      status: 'running' as const,
      stages: STAGES.map(({ id, label, role }) => ({ id, label, role, status: 'pending' as const })),
    };
    this.runs.set(app, run);
    if (at > 1) this.say(app, 'you', request);
    this.enter(app, run, at);
  }

  /** Marks everything before a stage as done, starts it, and books the next one. */
  private enter(app: string, run: RunState & { criteria: string[] }, at: number): void {
    run.stages.forEach((stage, i) => (stage.status = i < at ? 'done' : i === at ? 'active' : 'pending'));
    const stage = STAGES[at];
    if (!stage) {
      run.status = 'done';
      this.say(app, 'office', `"${run.request}" is ready as a draft pull request. The team is off to lunch.`);
      const next = (REQUESTS[app] ?? []).find(({ request }) => request !== run.request);
      if (next) this.later(40_000, () => this.runs.get(app) === run && this.open(app, next, 0));
      return this.changed();
    }
    if (stage.id === 'approval') {
      run.status = 'waiting';
      run.stages[at]!.status = 'waiting';
      return this.say(app, 'product', 'The spec is ready for you.', { spec: { runId: run.id, title: run.request, criteria: run.criteria } });
    }
    this.changed();
    this.later(STEP_MS, () => {
      if (this.runs.get(app) !== run || run.status !== 'running') return;
      if (stage.done) this.say(app, stage.role, stage.done);
      this.enter(app, run, at + 1);
    });
  }

  private describe(app: string): string {
    const run = this.runs.get(app);
    const now = STAGES.find(({ id }) => run?.stages.some((stage) => stage.id === id && (stage.status === 'active' || stage.status === 'waiting')));
    return run && now ? `"${run.request}": ${ROLE_NAMES[now.role]} is on it. ${now.activity}.` : 'The team is on a break. Send a feature request to call them in.';
  }

  private say(app: string, from: ChatMessage['from'], text: string, extra: Partial<ChatMessage> = {}): void {
    this.messages = [...this.messages, { id: String(this.nextId++), at: Date.now(), app, from, text, ...extra }].slice(-200);
    this.changed();
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private changed(): void {
    const apps: AppState[] = Object.keys(REQUESTS).map((id) => {
      const run = this.runs.get(id);
      return { id, name: id.charAt(0).toUpperCase() + id.slice(1), run, agents: ROLES.map((role) => sampleAgent(role, run)) };
    });
    this.emit(structuredClone({ apps, messages: this.messages }));
  }
}

function sampleAgent(role: Role, run: RunState | undefined): AgentState {
  const mine = run && (run.status === 'running' || run.status === 'waiting') ? run.stages.filter((stage) => stage.role === role) : [];
  const now = mine.find((stage) => stage.status === 'active' || stage.status === 'waiting');
  if (now) {
    const activity = STAGES.find(({ id }) => id === now.id)!.activity;
    return { role, status: now.status === 'waiting' ? 'waiting' : 'working', activity };
  }
  if (mine.some((stage) => stage.status === 'pending')) return { role, status: 'ready', activity: 'Ready at the desk' };
  return { role, status: 'idle', activity: 'On a break' };
}
