import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Mastra } from '@mastra/core/mastra';
import type { TracingContext } from '@mastra/core/observability';
import { createStep } from '@mastra/core/workflows';
import { appDir, type AppName } from '../config';
import { FeatureSpec } from '../schemas/handoffs';
import { RequestInput, SpecHandoff } from '../schemas/run';
import { askAgent } from './ask-agent';

interface SpecRequest {
  app: AppName;
  request: string;
  /** Set when you asked for changes at the approval gate. */
  change?: { spec: FeatureSpec; notes: string };
}

/** Asks the product agent for a spec, or for a new version of one. */
export async function writeSpec(
  mastra: Mastra,
  { app, request, change }: SpecRequest,
  options: { abortSignal?: AbortSignal; tracingContext?: TracingContext },
): Promise<FeatureSpec> {
  const readme = await readFile(path.join(appDir(app), 'docs', 'README.md'), 'utf8').catch(() => 'No description yet.');
  const parts = [`What the ${app} app does today:\n\n${readme}`, `Feature request:\n\n${request}`];
  if (change) {
    parts.push(`Your current spec:\n\n${JSON.stringify(change.spec, null, 2)}`, `Revise it as the reviewer asks:\n\n${change.notes}`);
  }
  return askAgent(mastra, { agent: 'productAgent', prompt: parts.join('\n\n---\n\n'), schema: FeatureSpec, ...options });
}

export const productStep = createStep({
  id: 'product',
  description: 'The product agent turns the request into a FeatureSpec.',
  inputSchema: RequestInput,
  outputSchema: SpecHandoff,
  execute: async ({ inputData, mastra, abortSignal, tracingContext }) => ({
    ...inputData,
    spec: await writeSpec(mastra, inputData, { abortSignal, tracingContext }),
  }),
});
