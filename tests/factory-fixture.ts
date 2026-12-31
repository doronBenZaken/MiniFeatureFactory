import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { vi } from 'vitest';
import type { FeatureSpec } from '../src/mastra/schemas/handoffs';
import { startFakeClaude, type Reply, type Role } from './fake-claude';

// One server per test file: Mastra's model router keeps the first base URL it sees.
const claude = await startFakeClaude();

const REPO = path.resolve(import.meta.dirname, '..');

export const request = 'Show how many todos are still open above the list.';

export const spec: FeatureSpec = {
  slug: 'open-count',
  title: 'Show how many todos are open',
  problem: 'People cannot see at a glance how much is left.',
  userStories: ['As a user, I want to see how many todos are open, so that I know what is left.'],
  acceptanceCriteria: [
    { id: 'AC-1', given: 'one open todo', when: 'I look at the list', then: 'I see "1 open"' },
    { id: 'AC-2', given: 'no todos', when: 'I open the app', then: 'I still see "Nothing to do yet."' },
  ],
  outOfScope: ['Filtering'],
  risks: [],
};

export const testFile = `import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '../src/App';

it('AC-1 counts open todos', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByLabelText('New todo'), 'Write tests');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  expect(screen.getByText('1 open')).toBeInTheDocument();
});

it('AC-2 keeps the empty message', () => {
  render(<App />);
  expect(screen.getByText('Nothing to do yet.')).toBeInTheDocument();
});
`;

const tests = [
  { acId: 'AC-1', name: 'AC-1 counts open todos' },
  { acId: 'AC-2', name: 'AC-2 keeps the empty message' },
];

/** A full, successful run. The coder first tries to change a test, which the workspace must refuse. */
export const goodScript = (): Record<Role, Reply[]> => ({
  product: [{ answer: spec }],
  testing: [
    { tools: [{ name: 'read_file', input: { path: 'src/App.tsx' } }] },
    { tools: [{ name: 'write_file', input: { path: 'tests/open-count.test.tsx', content: testFile } }] },
    { answer: { tests } },
  ],
  coder: [
    { tools: [{ name: 'write_file', input: { path: 'tests/open-count.test.tsx', content: '// gone' } }] },
    { tools: [{ name: 'read_file', input: { path: 'src/App.tsx' } }] },
    {
      tools: [
        {
          name: 'edit_file',
          input: {
            path: 'src/App.tsx',
            old_string: '        <ul>',
            new_string: '        <>\n        <p>{todos.filter((todo) => !todo.done).length} open</p>\n        <ul>',
          },
        },
      ],
    },
    { tools: [{ name: 'edit_file', input: { path: 'src/App.tsx', old_string: '        </ul>', new_string: '        </ul>\n        </>' } }] },
    { answer: { summary: 'Adds a count of open todos above the list.', notesForReviewer: ['The count hides when the list is empty.'] } },
  ],
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });

/**
 * A throwaway copy of this repo with its own local `origin`, plus a scripted Claude, so a run can
 * make branches and commits without touching your checkout or the network.
 */
export async function startFactory(script: Record<Role, Reply[]>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'factory-e2e-'));
  const root = path.join(dir, 'checkout');
  const origin = path.join(dir, 'server', 'acme', 'factory.git');
  const files = git(REPO, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
  for (const file of new Set(files)) {
    try {
      cpSync(path.join(REPO, file), path.join(root, file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; // deleted but not committed yet
    }
  }
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'add', '--all');
  git(root, 'commit', '--quiet', '-m', 'start');
  git(dir, 'clone', '--quiet', '--bare', root, origin);
  git(root, 'remote', 'add', 'origin', origin);

  const requests = claude.play(script);
  vi.stubEnv('FACTORY_ROOT', root);
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  vi.stubEnv('ANTHROPIC_BASE_URL', claude.url);
  vi.stubEnv('GITHUB_TOKEN', '');
  return {
    root,
    origin,
    server: path.join(dir, 'server'),
    requests,
    git: (...args: string[]) => git(root, ...args),
    stop() {
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
