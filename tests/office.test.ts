import { Mastra } from '@mastra/core/mastra';
import { InMemoryStore } from '@mastra/core/storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coderAgent } from '../src/mastra/agents/coder';
import { productAgent } from '../src/mastra/agents/product';
import { testingAgent } from '../src/mastra/agents/testing';
import { Office } from '../src/mastra/office/office';
import type { AgentStatus, OfficeSnapshot, Role } from '../src/mastra/office/protocol';
import { featureFactoryWorkflow } from '../src/mastra/workflows/feature-factory';
import { goodScript, request, spec, startFactory } from './factory-fixture';

function newMastra() {
  return new Mastra({
    agents: { productAgent, testingAgent, coderAgent },
    workflows: { featureFactoryWorkflow }, storage: new InMemoryStore(),
  });
}

function statuses(snapshot: OfficeSnapshot): Record<Role, AgentStatus> {
  return Object.fromEntries(snapshot.apps[0]!.agents.map((a) => [a.role, a.status])) as Record<Role, AgentStatus>;
}

describe('office', () => {
  let factory: Awaited<ReturnType<typeof startFactory>> | undefined;
  beforeEach(async () => {
    factory = await startFactory(goodScript());
  });
  afterEach(() => factory?.stop());

  it('calls the team in, waits for you, then sends everyone back on a break', async () => {
    const office = new Office(newMastra());
    const working: string[] = [];
    office.subscribe((s) => {
      for (const agent of s.apps[0]!.agents) if (agent.status === 'working') working.push(agent.activity);
    });
    expect(new Set(Object.values(statuses(office.snapshot())))).toEqual(new Set(['idle']));

    await office.chat({ app: 'todo', text: request });
    let now = office.snapshot();
    expect(now.apps[0]!.run?.status).toBe('waiting');
    expect(statuses(now)).toEqual({ product: 'waiting', testing: 'ready', coder: 'ready', ux: 'idle', reviewer: 'idle', docs: 'idle' });
    expect(now.messages.at(-1)?.spec?.title).toBe(spec.title);

    await office.chat({ app: 'todo', text: 'approve' });
    now = office.snapshot();
    expect(now.apps[0]!.run?.status).toBe('done');
    expect(now.messages.find((m) => m.spec)?.spec?.decision).toBe('approve');
    expect(now.messages.at(-1)?.text).toContain('GITHUB_TOKEN is not set');
    expect(now.messages.at(-2)?.text).toMatch(/Typecheck passed, lint passed, \d+ tests passed and 0 failed/);
    expect(new Set(Object.values(statuses(now)))).toEqual(new Set(['idle']));
    expect(new Set(working)).toEqual(
      new Set([
        'Writing the spec',
        'Setting up a branch for this run',
        'Writing failing tests',
        'Checking that the new tests fail',
        'Making the tests pass',
        'Running typecheck, lint and tests',
        'Opening the draft pull request',
      ]),
    );
  });

  it('finds a spec that was waiting before a restart, and can reject it', async () => {
    const mastra = newMastra();
    await new Office(mastra).chat({ app: 'todo', text: request });

    const office = new Office(mastra);
    await office.restore();
    const run = office.snapshot().apps[0]!.run!;
    expect(run).toMatchObject({ status: 'waiting', request });

    await office.decide({ app: 'todo', runId: run.id, decision: 'reject', notes: 'Too big' });
    expect(office.snapshot().apps[0]!.run?.status).toBe('rejected');
  });

  it('sends an edit back to the product agent and shows the new spec', async () => {
    const script = goodScript();
    script.product.push({ answer: { ...spec, title: 'Shorter title' } });
    factory!.stop();
    factory = await startFactory(script);
    const office = new Office(newMastra());
    await office.chat({ app: 'todo', text: request });
    await office.chat({ app: 'todo', text: 'edit: shorten the title' });

    const now = office.snapshot();
    expect(now.apps[0]!.run?.status).toBe('waiting');
    expect(statuses(now).product).toBe('waiting');
    expect(now.messages.flatMap((m) => (m.spec ? [[m.spec.title, m.spec.decision]] : []))).toEqual([
      [spec.title, 'edit'],
      ['Shorter title', undefined],
    ]);
  });

  it('says why a run stopped', async () => {
    factory!.stop();
    factory = await startFactory({ product: [], testing: [], coder: [] });
    const office = new Office(newMastra());
    await office.chat({ app: 'todo', text: request });
    expect(office.snapshot().apps[0]!.run?.status).toBe('failed');
    expect(office.snapshot().messages.at(-1)?.text).toBe('The run stopped at "Spec". No reply left for product');
  });

  it('answers questions without starting a run, and takes one request at a time', async () => {
    const office = new Office(newMastra());
    await office.chat({ app: 'todo', text: 'What is everyone up to today?' });
    expect(office.snapshot().apps[0]!.run).toBeUndefined();

    await office.chat({ app: 'todo', text: request });
    await office.chat({ app: 'todo', text: 'Also add a dark theme to the app' });
    expect(office.snapshot().apps[0]!.run?.request).toBe(request);
    expect(office.snapshot().messages.at(-1)?.text).toContain('waiting for you');
  });

  it('says plainly when an agent cannot talk', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const office = new Office(newMastra());
    await office.chat({ app: 'todo', to: 'reviewer', text: 'Hi' });
    expect(office.snapshot().messages.at(-1)?.text).toContain('M2');
    await office.chat({ app: 'todo', to: 'coder', text: 'Hi' });
    expect(office.snapshot().messages.at(-1)?.text).toContain('ANTHROPIC_API_KEY');
  });
});
