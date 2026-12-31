import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RequestContext } from '@mastra/core/request-context';
import { describe, expect, it } from 'vitest';
import { withoutSecrets } from '../src/mastra/checks/run-command';
import { confirmRed } from '../src/mastra/steps/confirm-red';
import { appWorkspace, ScopedFilesystem } from '../src/mastra/workspace/app-workspace';
import { spec } from './factory-fixture';

describe('write limits', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'factory-scope-'));
  for (const folder of ['src', 'tests']) mkdirSync(path.join(dir, folder));
  writeFileSync(path.join(dir, 'tests', 'a.test.ts'), 'original');
  const files = new ScopedFilesystem(dir, 'src');

  it('lets an agent read everything and write in its own folder', async () => {
    expect(await files.readFile('tests/a.test.ts', { encoding: 'utf-8' })).toBe('original');
    await files.writeFile('src/new/b.ts', 'b', { recursive: true });
    await files.moveFile('src/new/b.ts', 'src/c.ts');
    expect(await files.readFile('src/c.ts', { encoding: 'utf-8' })).toBe('b');
  });

  it.each(['tests/a.test.ts', 'src/../tests/a.test.ts', path.join(dir, 'tests/a.test.ts'), 'package.json', 'src-other/x.ts', '../x.ts', 'src'])(
    'refuses to change %s',
    async (target) => {
      await expect(files.writeFile(target, 'x')).rejects.toThrow('only files inside src/');
      await expect(files.appendFile(target, 'x')).rejects.toThrow('only files inside src/');
      await expect(files.deleteFile(target)).rejects.toThrow('only files inside src/');
      await expect(files.rmdir(target, { recursive: true })).rejects.toThrow('only files inside src/');
      await expect(files.moveFile('src/c.ts', target)).rejects.toThrow('only files inside src/');
      await expect(files.copyFile('src/c.ts', target)).rejects.toThrow('only files inside src/');
    },
  );

  it('leaves the refused files as they were, and gives no file tools outside a run', async () => {
    expect(readFileSync(path.join(dir, 'tests/a.test.ts'), 'utf8')).toBe('original');
    expect(appWorkspace('x', 'src')({ requestContext: new RequestContext() })).toBeUndefined();
  });

  it('hides keys from commands that run agent code', () => {
    const env = { PATH: '/bin', ANTHROPIC_API_KEY: 'a', GITHUB_TOKEN: 'b', GIT_CONFIG_VALUE_0: 'c' };
    expect(withoutSecrets(env)).toEqual({ PATH: '/bin' });
  });
});

describe('confirmRed', () => {
  const report = (failed: string[], acCoverage: Record<string, string[]>) => ({
    passed: 0,
    failed: failed.map((test) => ({ test, message: 'boom' })),
    acCoverage,
  });

  it('keeps only this feature\'s tests and notes criteria that already pass', () => {
    const now = { 'AC-1': ['AC-1 old', 'AC-1 new'], 'AC-2': ['AC-2 new'] };
    expect(confirmRed(spec, report(['AC-1 new'], now), { 'AC-1': ['AC-1 old'] })).toEqual({
      testsByAc: { 'AC-1': ['AC-1 new'], 'AC-2': ['AC-2 new'] },
      alreadyPassing: ['AC-2'],
    });
  });

  it('stops when a criterion has no new test, and says why a file did not load', () => {
    expect(() => confirmRed(spec, report(['tests/x.test.ts'], { 'AC-1': ['AC-1 old'] }), { 'AC-1': ['AC-1 old'] })).toThrow(
      'No new test ran for AC-1, AC-2. tests/x.test.ts: boom',
    );
  });

  it('stops when nothing fails', () => {
    expect(() => confirmRed(spec, report([], { 'AC-1': ['AC-1 a'], 'AC-2': ['AC-2 b'] }), {})).toThrow('already passes');
  });
});
