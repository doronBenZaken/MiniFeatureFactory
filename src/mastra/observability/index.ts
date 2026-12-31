import type { ObservabilityExporter } from '@mastra/core/observability';
import { LangfuseExporter } from '@mastra/langfuse';
import { MastraStorageExporter, Observability, SensitiveDataFilter } from '@mastra/observability';
import type { SamplingStrategy } from '@mastra/observability';
import { AgentCostExporter } from './agent-cost-exporter';
import { FactorySpanTagger } from './factory-span-tagger';

export { AgentCostExporter, formatReport } from './agent-cost-exporter';
export type { RoleUsage, RunCostReport } from './agent-cost-exporter';
export { FactorySpanTagger, roleOf } from './factory-span-tagger';
export { ROLE_BY_ENTITY } from './roles';

export const SERVICE_NAME = 'mini-feature-factory';

/** Shared so other code (the run report, the token budget) can read per-role cost by trace id. */
export const agentCostExporter = new AgentCostExporter();

/**
 * TRACE_SAMPLE_RATE between 0 and 1. Unset means 1: trace every run, which is right for
 * development and for a factory that runs a few times a day. Lower it only for high volume.
 */
export function samplingFromEnv(rate = process.env.TRACE_SAMPLE_RATE): SamplingStrategy {
  if (rate === undefined || rate === '') return { type: 'always' };
  const probability = Number(rate);
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error(`TRACE_SAMPLE_RATE must be a number from 0 to 1, got "${rate}"`);
  }
  if (probability === 1) return { type: 'always' };
  if (probability === 0) return { type: 'never' };
  return { type: 'ratio', probability };
}

export function langfuseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY);
}

/**
 * Tracing for the factory. Every workflow run becomes one trace, with spans for each step,
 * agent run, model call and tool call.
 *
 * Exporters (where traces go):
 * - MastraStorageExporter: the local LibSQL store, so traces show in Studio (`pnpm dev`, Observability tab).
 * - AgentCostExporter: tokens and cost per agent role, logged at the end of each run.
 * - LangfuseExporter: only when LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set.
 *
 * Span processors (run on every span before any exporter sees it):
 * - FactorySpanTagger: agentRole, featureId, factoryRunId, sessionId, tags and trace name.
 * - SensitiveDataFilter: redacts fields such as passwords, tokens and API keys.
 */
export function createObservability(): Observability {
  const exporters: ObservabilityExporter[] = [new MastraStorageExporter(), agentCostExporter];
  if (langfuseConfigured()) {
    // Reads LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY and LANGFUSE_BASE_URL from the environment.
    exporters.push(new LangfuseExporter());
  }

  return new Observability({
    configs: {
      default: {
        serviceName: SERVICE_NAME,
        sampling: samplingFromEnv(),
        exporters,
        spanOutputProcessors: [new FactorySpanTagger(), new SensitiveDataFilter()],
      },
    },
  });
}
