import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { appDir, BASE_BRANCH, findRepoRoot, type AppName } from '../config';
import { TestReport } from '../schemas/handoffs';
import { runCommand, tail } from './run-command';
import { toTestReport } from './vitest-report';

/**
 * Deterministic checks the workflow runs as plain steps. `root` is the checkout to run in. Agents never get a shell:
 * they get these results as typed data.
 */

export const CommandCheck = z.object({
  ok: z.boolean(),
  exitCode: z.number(),
  output: z.string(),
});
export type CommandCheck = z.infer<typeof CommandCheck>;

export const TestCheck = z.object({
  ok: z.boolean(),
  report: TestReport,
  output: z.string(),
});
export type TestCheck = z.infer<typeof TestCheck>;

export const DiffCheck = z.object({
  available: z.boolean(),
  base: z.string(),
  stat: z.string(),
  diff: z.string(),
});
export type DiffCheck = z.infer<typeof DiffCheck>;

async function pnpmExec(app: AppName, args: string[], root?: string): Promise<CommandCheck> {
  const result = await runCommand('pnpm', ['exec', ...args], { cwd: appDir(app, root) });
  return {
    ok: result.exitCode === 0,
    exitCode: result.exitCode,
    output: tail(`${result.stdout}\n${result.stderr}`),
  };
}

export function runTypecheck(app: AppName, root?: string): Promise<CommandCheck> {
  return pnpmExec(app, ['tsc', '--noEmit'], root);
}

export function runLint(app: AppName, root?: string): Promise<CommandCheck> {
  return pnpmExec(app, ['eslint', '.'], root);
}

/** Runs the app's whole Vitest suite with the JSON reporter and parses the result. */
export async function runTests(app: AppName, root?: string): Promise<TestCheck> {
  const outDir = await mkdtemp(path.join(tmpdir(), 'factory-vitest-'));
  const outFile = path.join(outDir, 'report.json');
  try {
    const result = await runCommand(
      'pnpm',
      ['exec', 'vitest', 'run', '--reporter=json', `--outputFile=${outFile}`],
      { cwd: appDir(app, root) },
    );
    const output = tail(`${result.stdout}\n${result.stderr}`);
    let report: TestReport;
    try {
      report = toTestReport(JSON.parse(await readFile(outFile, 'utf8')));
    } catch {
      report = { passed: 0, failed: [{ test: '(vitest)', message: output || 'No JSON report written' }], acCoverage: {} };
    }
    return { ok: result.exitCode === 0 && report.failed.length === 0, report, output };
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

/** The app's changes on this branch compared with BASE_BRANCH (git diff base...HEAD). */
export async function getDiff(app: AppName, base: string = BASE_BRANCH, root: string = findRepoRoot()): Promise<DiffCheck> {
  const appPath = path.relative(root, appDir(app, root));
  const range = `${base}...HEAD`;
  const stat = await runCommand('git', ['diff', '--stat', range, '--', appPath], { cwd: root });
  if (stat.exitCode !== 0) {
    return { available: false, base, stat: tail(stat.stderr, 1_000), diff: '' };
  }
  const diff = await runCommand('git', ['diff', range, '--', appPath], { cwd: root });
  return { available: diff.exitCode === 0, base, stat: stat.stdout.trim(), diff: tail(diff.stdout, 20_000) };
}

export const AppChecks = z.object({
  ok: z.boolean(),
  typecheck: CommandCheck,
  lint: CommandCheck,
  tests: TestCheck,
  diff: DiffCheck,
});
export type AppChecks = z.infer<typeof AppChecks>;

/** Combines the four checks. `ok` means typecheck, lint and every test passed. */
export function summarizeChecks(parts: Omit<AppChecks, 'ok'>): AppChecks {
  return { ok: parts.typecheck.ok && parts.lint.ok && parts.tests.ok, ...parts };
}

/** `at` points the checks at a run's own worktree and base commit. Without it they use this checkout. */
export async function runAllChecks(app: AppName, at?: { root: string; base: string }): Promise<AppChecks> {
  const [typecheck, lint, tests, diff] = await Promise.all([
    runTypecheck(app, at?.root),
    runLint(app, at?.root),
    runTests(app, at?.root),
    getDiff(app, at?.base, at?.root),
  ]);
  return summarizeChecks({ typecheck, lint, tests, diff });
}
