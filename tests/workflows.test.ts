import { Mastra } from '@mastra/core/mastra';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coderAgent } from '../src/mastra/agents/coder';
import { productAgent } from '../src/mastra/agents/product';
import { testingAgent } from '../src/mastra/agents/testing';
import { checkAppWorkflow } from '../src/mastra/workflows/check-app';
import { featureFactoryWorkflow } from '../src/mastra/workflows/feature-factory';
import { goodScript, request, spec, startFactory } from './factory-fixture';

// These run the real checks against apps/todo, so they need `pnpm install` first.
// With no storage set, Mastra keeps run snapshots in memory, which is enough to suspend and resume.
const mastra = new Mastra({
  agents: { productAgent, testingAgent, coderAgent },
  workflows: { checkAppWorkflow, featureFactoryWorkflow },
});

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

describe('feature-factory workflow', () => {
  let factory: Awaited<ReturnType<typeof startFactory>> | undefined;
  afterEach(() => {
    factory?.stop();
    factory = undefined;
  });

  async function runToGate(script = goodScript()) {
    factory = await startFactory(script);
    const run = await mastra.getWorkflow('featureFactoryWorkflow').createRun();
    const paused = await run.start({ inputData: { app: 'todo', request } });
    expect(paused.status).toBe('suspended');
    return { run, factory, decide: (resumeData: object) => run.resume({ step: 'spec-approval-gate', resumeData }) };
  }

  it('writes failing tests, then code that passes them, on a branch of its own', async () => {
    const { decide, factory, run } = await runToGate();
    const head = factory.git('rev-parse', 'HEAD');
    const finished = await decide({ decision: 'approve' });
    if (finished.status !== 'success') throw finished.status === 'failed' ? finished.error : new Error(finished.status);

    const { result } = finished;
    expect(result.outcome).toBe('checked');
    expect(result.notes).toContain('GITHUB_TOKEN');
    expect(result.checks).toMatchObject({ ok: true, typecheck: { ok: true }, lint: { ok: true } });
    expect(result.checks?.diff.diff).toContain('open</p>');
    expect(result.testSuite).toEqual({
      filesChanged: ['tests/open-count.test.tsx'],
      testsByAc: { 'AC-1': ['AC-1 counts open todos'], 'AC-2': ['AC-2 keeps the empty message'] },
    });
    // The coder also wrote to tests/, and the workspace refused it.
    expect(result.codeChange?.filesChanged).toEqual(['src/App.tsx']);
    expect(JSON.stringify(factory.requests.coder[1]!.messages.at(-1))).toMatch(/only files inside src\/ can be changed/);
    expect(factory.requests.product[0]!.tools ?? []).toEqual([]);

    const log = factory.git('log', '--format=%an: %s', `main..${result.branch}`).trim().split('\n');
    expect(log).toEqual([
      'MiniFeatureFactory: feat(todo): Show how many todos are open',
      'MiniFeatureFactory: test(todo): failing tests for open-count',
    ]);
    // Your checkout stays where it was, and the run's folder is gone.
    expect(factory.git('rev-parse', 'HEAD')).toBe(head);
    expect(factory.git('status', '--porcelain')).toBe('');
    expect(existsSync(path.join(factory.root, 'runs', run.runId))).toBe(false);
  });

  it('pushes the branch and opens a draft pull request when there is a token', async () => {
    const { decide, factory } = await runToGate();
    let pull: Record<string, unknown> = {};
    const github = createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      pull = { url: req.url, ...JSON.parse(raw) };
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ html_url: 'https://github.test/pull/1' }));
    });
    await new Promise<void>((resolve) => github.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('GITHUB_TOKEN', 'test-token');
    vi.stubEnv('GITHUB_SERVER_URL', factory.server);
    vi.stubEnv('GITHUB_API_URL', `http://127.0.0.1:${(github.address() as AddressInfo).port}`);

    const finished = await decide({ decision: 'approve' });
    github.close();
    if (finished.status !== 'success') throw finished.status === 'failed' ? finished.error : new Error(finished.status);
    expect(finished.result).toMatchObject({ outcome: 'pull-request', pullRequestUrl: 'https://github.test/pull/1' });
    expect(pull).toMatchObject({ url: '/repos/acme/factory/pulls', draft: true, base: 'main', head: finished.result.branch, title: spec.title });
    expect(pull.body).toMatch(/\*\*AC-2\*\*.*tests pass \(they also passed before the change\)/);
    expect(factory.git('ls-remote', 'origin', `refs/heads/${finished.result.branch}`)).not.toBe('');
  });

  it('revises the spec with your notes and waits again', async () => {
    const script = goodScript();
    script.product.push({ answer: { ...spec, title: 'Shorter title' } });
    const { decide, factory } = await runToGate(script);
    expect((await decide({ decision: 'edit', notes: 'Shorten the title' })).status).toBe('suspended');
    expect(JSON.stringify(factory.requests.product[1]!.messages)).toContain('Shorten the title');

    const finished = await decide({ decision: 'reject', notes: 'Too big for one PR' });
    if (finished.status !== 'success') throw finished.status === 'failed' ? finished.error : new Error(finished.status);
    expect(finished.result).toMatchObject({ outcome: 'rejected', notes: 'Too big for one PR', spec: { title: 'Shorter title' } });
    expect(finished.steps['create-branch']).toBeUndefined();
    expect(factory.git('branch', '--list', 'factory/*')).toBe('');
  });
});
