import { Mastra } from '@mastra/core/mastra';
import { describe, expect, it, vi } from 'vitest';
import { checkAppWorkflow } from '../src/mastra/workflows/check-app';
import { featureFactoryWorkflow } from '../src/mastra/workflows/feature-factory';

// These run the real checks against apps/todo, so they need `pnpm install` first.
// With no storage set, Mastra keeps run snapshots in memory, which is enough to suspend and resume.
const mastra = new Mastra({ workflows: { checkAppWorkflow, featureFactoryWorkflow } });

describe('check-app workflow', () => {
  it('reports the todo app as passing typecheck, lint and its tests', async () => {
    // `mastra dev` sets NODE_ENV=production; the checks must still run the app's tests in test mode.
    vi.stubEnv('NODE_ENV', 'production');
    const run = await mastra.getWorkflow('checkAppWorkflow').createRun();
    const result = await run.start({ inputData: { app: 'todo' } });
    vi.unstubAllEnvs();

    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    expect(result.result.typecheck.ok).toBe(true);
    expect(result.result.lint.ok).toBe(true);
    expect(result.result.tests.report.failed).toEqual([]);
    expect(result.result.tests.report.passed).toBeGreaterThanOrEqual(3);
    expect(result.result.ok).toBe(true);
  });
});

describe('feature-factory workflow skeleton', () => {
  const inputData = { app: 'todo' as const, request: 'Let users add a due date to a todo and sort by it.' };

  it('pauses at the spec approval gate, then runs the checks once approved', async () => {
    const run = await mastra.getWorkflow('featureFactoryWorkflow').createRun();
    const paused = await run.start({ inputData });

    expect(paused.status).toBe('suspended');
    if (paused.status !== 'suspended') return;
    expect(paused.suspended[0]).toEqual(['spec-approval-gate']);

    const finished = await run.resume({ step: 'spec-approval-gate', resumeData: { decision: 'approve' } });
    expect(finished.status).toBe('success');
    if (finished.status !== 'success') return;
    expect(finished.result.outcome).toBe('checked');
    expect(finished.result.spec.slug).toBe('let-users-add-a-due-date-to-a-todo-and-s');
    expect(finished.result.checks?.ok).toBe(true);
  });

  it('ends cleanly when the spec is rejected', async () => {
    const run = await mastra.getWorkflow('featureFactoryWorkflow').createRun();
    await run.start({ inputData });

    const finished = await run.resume({
      step: 'spec-approval-gate',
      resumeData: { decision: 'reject', notes: 'Too big for one PR' },
    });
    expect(finished.status).toBe('success');
    if (finished.status !== 'success') return;
    expect(finished.result).toMatchObject({ outcome: 'rejected', notes: 'Too big for one PR' });
    expect(finished.steps['run-checks']).toBeUndefined();
  });
});
