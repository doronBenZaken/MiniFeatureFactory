import { execFile } from 'node:child_process';

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs a command without a shell and never throws on a non-zero exit, so a failing
 * check becomes data for the workflow instead of an exception.
 */
export function runCommand(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number; env?: NodeJS.ProcessEnv },
): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 120_000,
        maxBuffer: 10 * 1024 * 1024,
        // `mastra dev` runs with NODE_ENV=production, which loads React's production build,
        // where act() is missing and component tests fail. Checks always run as tests.
        env: { ...withoutSecrets(process.env), NODE_ENV: 'test', CI: '1', FORCE_COLOR: '0', ...options.env },
      },
      (error, stdout, stderr) => {
        const code = error && typeof error.code === 'number' ? error.code : error ? 1 : 0;
        resolve({ exitCode: code, stdout: String(stdout), stderr: String(stderr || error?.message || '') });
      },
    );
  });
}

/**
 * The checks run code that agents wrote, so it must not find API keys in its environment.
 * GIT_CONFIG_* can carry login headers, so it goes too. A command that needs any of these gets it
 * through `options.env`.
 */
export function withoutSecrets(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|^GIT_CONFIG_/i.test(name)));
}

/** Keeps the end of long tool output, which is where errors usually are. */
export function tail(text: string, maxChars = 4_000): string {
  const trimmed = text.trim();
  return trimmed.length <= maxChars ? trimmed : `...${trimmed.slice(-maxChars)}`;
}
