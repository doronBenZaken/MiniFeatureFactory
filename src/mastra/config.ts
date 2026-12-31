import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/** Starter apps the factory may change. Each lives in apps/<name>/. M4 adds the other four. */
export const STARTER_APPS = ['todo'] as const;
export const AppName = z.enum(STARTER_APPS);
export type AppName = z.infer<typeof AppName>;

/** Hard limit on build loop attempts (used from M2). */
export const MAX_ITERATIONS = 3;

/** Hard limit on model calls in one agent's turn. Mastra stops at 5 by default, too few to read, write and answer. */
export const MAX_AGENT_STEPS = 60;

/** Branch that diffs are taken against. */
export const BASE_BRANCH = process.env.BASE_BRANCH ?? 'main';

/**
 * Finds the repo root by walking up to pnpm-workspace.yaml.
 * `mastra dev` runs the bundle from .mastra/output, so process.cwd() is not always the root.
 * Set FACTORY_ROOT to skip the search.
 */
export function findRepoRoot(start: string = process.cwd()): string {
  if (process.env.FACTORY_ROOT) return path.resolve(process.env.FACTORY_ROOT);
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`Could not find the repo root (pnpm-workspace.yaml) above ${start}`);
    dir = parent;
  }
}

/** Absolute path of a starter app. The app name is checked against STARTER_APPS first. */
export function appDir(app: AppName, root: string = findRepoRoot()): string {
  return path.join(root, 'apps', AppName.parse(app));
}
