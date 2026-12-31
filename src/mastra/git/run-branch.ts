import path from 'node:path';
import { runCommand, tail } from '../checks/run-command';
import { BASE_BRANCH, findRepoRoot, type AppName } from '../config';
import type { RunBranch } from '../schemas/run';

/** Commits are marked as the factory's own, whoever runs it. */
const IDENTITY = [
  '-c', 'user.name=MiniFeatureFactory',
  '-c', 'user.email=factory@minifeaturefactory.invalid',
  '-c', 'commit.gpgsign=false',
];

/** Runs one of the factory's own git or pnpm commands. No agent code runs here, so it gets the full environment. */
async function must(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv): Promise<string> {
  const { exitCode, stdout, stderr } = await runCommand(command, args, {
    cwd,
    env: { ...process.env, NODE_ENV: 'test', ...env },
    timeoutMs: 300_000,
  });
  if (exitCode !== 0) {
    throw new Error(`${command} ${args.find((arg) => /^[a-z]/.test(arg) && !arg.includes('=')) ?? ''} failed: ${tail(stderr || stdout, 1_000)}`);
  }
  return stdout;
}

/**
 * Starts a run's branch from the latest base branch, in its own worktree under runs/.
 * Your checkout, its branch and any uncommitted work stay as they are.
 */
export async function createRunBranch(slug: string, runId: string): Promise<RunBranch> {
  const root = findRepoRoot();
  const name = `factory/${slug.slice(0, 40).replace(/-+$/, '')}-${runId.slice(0, 8)}`;
  const dir = path.join(root, 'runs', runId);
  const fetched = await runCommand('git', ['fetch', '--quiet', 'origin', BASE_BRANCH], { cwd: root, env: process.env });
  // Offline or no remote: the local base branch is the best there is.
  const base = fetched.exitCode === 0 ? 'FETCH_HEAD' : BASE_BRANCH;
  const baseSha = (await must('git', ['rev-parse', '--verify', `${base}^{commit}`], root)).trim();
  await must('git', ['worktree', 'add', '--quiet', '-b', name, dir, baseSha], root);
  await must('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], dir);
  return { name, dir, baseSha };
}

/** Commits what changed in one folder of the app and returns those files. An empty list means nothing changed. */
export async function commitChanges(branch: RunBranch, app: AppName, folder: 'src' | 'tests', message: string): Promise<string[]> {
  const scope = `apps/${app}/${folder}`;
  await must('git', ['add', '--all', '--', scope], branch.dir);
  const staged = await must('git', ['diff', '--cached', '--name-only', '-z', '--', scope], branch.dir);
  const files = staged.split('\0').filter(Boolean);
  if (files.length > 0) await must('git', [...IDENTITY, 'commit', '--quiet', '-m', message], branch.dir);
  return files.map((file) => path.posix.relative(`apps/${app}`, file));
}

/** Deletes the run's folder. The branch and its commits stay. */
export async function removeWorktree(branch: RunBranch): Promise<void> {
  await must('git', ['worktree', 'remove', '--force', branch.dir], findRepoRoot());
}

/** owner/name of the GitHub repository that `origin` points to. */
async function originRepo(): Promise<string> {
  const url = (await must('git', ['remote', 'get-url', 'origin'], findRepoRoot())).trim();
  const repo = /[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  if (!repo) throw new Error('Could not read the GitHub repository from the origin remote.');
  return repo;
}

/** Pushes the branch and opens a draft pull request. The factory never merges. */
export async function openDraftPullRequest(
  branch: RunBranch,
  pull: { title: string; body: string },
  token: string,
): Promise<string> {
  const repo = await originRepo();
  const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  // Through the environment, so the token never shows in the process list or in .git/config.
  const n = Number(process.env.GIT_CONFIG_COUNT ?? 0);
  const auth = {
    GIT_CONFIG_COUNT: String(n + 1),
    [`GIT_CONFIG_KEY_${n}`]: `http.${server}/.extraheader`,
    [`GIT_CONFIG_VALUE_${n}`]: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
    GIT_TERMINAL_PROMPT: '0',
  };
  await must('git', ['push', '--quiet', `${server}/${repo}.git`, `${branch.name}:refs/heads/${branch.name}`], branch.dir, auth);

  const response = await fetch(`${api}/repos/${repo}/pulls`, {
    method: 'POST',
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': 'mini-feature-factory',
    },
    body: JSON.stringify({ ...pull, head: branch.name, base: BASE_BRANCH, draft: true }),
  });
  if (!response.ok) {
    throw new Error(`The branch ${branch.name} is pushed, but GitHub refused the pull request (${response.status}): ${tail(await response.text(), 500)}`);
  }
  return ((await response.json()) as { html_url: string }).html_url;
}
