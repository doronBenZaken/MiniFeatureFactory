import type { Mastra } from '@mastra/core/mastra';
import type { TracingContext } from '@mastra/core/observability';
import { RequestContext } from '@mastra/core/request-context';
import type { z } from 'zod';
import { MAX_AGENT_STEPS } from '../config';
import { APP_DIR } from '../workspace/app-workspace';

interface Ask<Schema extends z.ZodType> {
  agent: 'productAgent' | 'testingAgent' | 'coderAgent';
  prompt: string;
  schema: Schema;
  /** App folder the agent works in. Leave out for agents without file tools. */
  appDir?: string;
  abortSignal?: AbortSignal;
  /** Links the agent's calls to the workflow run's trace. */
  tracingContext?: TracingContext;
}

/** Runs one agent to the end, tool calls included, and returns its answer checked against the schema. */
export async function askAgent<Schema extends z.ZodType>(mastra: Mastra, ask: Ask<Schema>): Promise<z.infer<Schema>> {
  const requestContext = new RequestContext();
  if (ask.appDir) requestContext.set(APP_DIR, ask.appDir);
  // Streamed because a long answer can outlive an HTTP timeout; the step still waits for the end.
  const stream = await mastra.getAgent(ask.agent).stream(ask.prompt, {
    structuredOutput: { schema: ask.schema },
    maxSteps: MAX_AGENT_STEPS,
    requestContext,
    abortSignal: ask.abortSignal,
    tracingContext: ask.tracingContext,
    // Each tool call resends the conversation, so let Claude read the repeated part from its cache.
    providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
  });
  const answer = ask.schema.safeParse(await stream.object);
  if (!answer.success) {
    throw new Error(`${ask.agent} did not finish with a usable answer (it stopped with "${await stream.finishReason}").`);
  }
  return answer.data;
}
