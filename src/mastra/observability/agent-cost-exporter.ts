import type { AnyExportedSpan, TracingEvent, UsageStats } from '@mastra/core/observability';
import { SpanType, TracingEventType } from '@mastra/core/observability';
import { BaseExporter, estimateModelCost } from '@mastra/observability';
import type { BaseExporterConfig } from '@mastra/observability';
import { ORCHESTRATOR_ROLE } from './roles';

/** Tokens and cost for one role within one trace. */
export interface RoleUsage {
  role: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** USD. `null` when no model call of this role had a known price. */
  costUsd: number | null;
}

export interface RunCostReport {
  traceId: string;
  featureId?: string;
  factoryRunId?: string;
  roles: RoleUsage[];
  total: RoleUsage;
}

/** Prices one model call. Returns USD, or undefined when the model has no known price. */
export type PriceModelCall = (call: { provider: string; model: string; usage: UsageStats }) => number | undefined;

export interface AgentCostExporterConfig extends BaseExporterConfig {
  /** Defaults to Mastra's own price list (the same one its token metrics use). */
  price?: PriceModelCall;
  /** Log the report each time a run's root span ends (finishes or suspends at a gate). Default true. */
  logReports?: boolean;
  /** How many recent runs to keep in memory for getReport(). Default 50. */
  maxRuns?: number;
}

const defaultPrice: PriceModelCall = ({ provider, model, usage }) =>
  // Providers can be reported as "anthropic.messages"; the price list is keyed by "anthropic".
  estimateModelCost({ provider: provider.split('.')[0] ?? provider, model, usage })?.totalCost;

/**
 * Adds up tokens and cost per agent role for each factory run, from the MODEL_GENERATION spans
 * (one per agent.generate call, so nothing is counted twice).
 *
 * Why its own exporter: Langfuse shows cost per call, and Mastra's metrics need an analytics store.
 * This gives a per-run answer to "which agent spends the money?" with no extra infrastructure,
 * logged at the end of every run and available from getReport() for the run report (M3)
 * and the token budget (M4).
 */
export class AgentCostExporter extends BaseExporter {
  name = 'agent-cost';

  readonly #price: PriceModelCall;
  readonly #logReports: boolean;
  readonly #maxRuns: number;
  readonly #runs = new Map<string, Omit<RunCostReport, 'roles' | 'total'> & { byRole: Map<string, RoleUsage> }>();

  constructor(config: AgentCostExporterConfig = {}) {
    super(config);
    this.#price = config.price ?? defaultPrice;
    this.#logReports = config.logReports ?? true;
    this.#maxRuns = config.maxRuns ?? 50;
  }

  protected async _exportTracingEvent(event: TracingEvent): Promise<void> {
    if (event.type !== TracingEventType.SPAN_ENDED) return;
    const span = event.exportedSpan;

    if (span.type === SpanType.MODEL_GENERATION) this.#addModelCall(span);

    if (span.isRootSpan && this.#logReports) {
      const report = this.getReport(span.traceId);
      if (report && report.total.calls > 0) this.logger.info(formatReport(report));
    }
  }

  /** Per-role tokens and cost for one trace, or undefined if it made no model calls. */
  getReport(traceId: string): RunCostReport | undefined {
    const run = this.#runs.get(traceId);
    if (!run) return undefined;
    const roles = [...run.byRole.values()].sort((a, b) => (b.costUsd ?? 0) - (a.costUsd ?? 0));
    const total = roles.reduce<RoleUsage>(
      (sum, r) => ({
        role: 'total',
        calls: sum.calls + r.calls,
        inputTokens: sum.inputTokens + r.inputTokens,
        outputTokens: sum.outputTokens + r.outputTokens,
        costUsd: r.costUsd === null ? sum.costUsd : (sum.costUsd ?? 0) + r.costUsd,
      }),
      { role: 'total', calls: 0, inputTokens: 0, outputTokens: 0, costUsd: null },
    );
    return { traceId: run.traceId, featureId: run.featureId, factoryRunId: run.factoryRunId, roles, total };
  }

  #addModelCall(span: AnyExportedSpan): void {
    const attributes = (span.attributes ?? {}) as { model?: string; provider?: string; usage?: UsageStats };
    const usage = attributes.usage ?? {};
    const role = (span.metadata?.agentRole as string | undefined) ?? ORCHESTRATOR_ROLE;

    let run = this.#runs.get(span.traceId);
    if (!run) {
      run = { traceId: span.traceId, byRole: new Map() };
      this.#runs.set(span.traceId, run);
      if (this.#runs.size > this.#maxRuns) this.#runs.delete(this.#runs.keys().next().value!);
    }
    run.featureId ??= span.metadata?.featureId;
    run.factoryRunId ??= span.metadata?.factoryRunId;

    const entry = run.byRole.get(role) ?? { role, calls: 0, inputTokens: 0, outputTokens: 0, costUsd: null };
    const cost =
      attributes.provider && attributes.model
        ? this.#price({ provider: attributes.provider, model: attributes.model, usage })
        : undefined;
    entry.calls += 1;
    entry.inputTokens += usage.inputTokens ?? 0;
    entry.outputTokens += usage.outputTokens ?? 0;
    if (cost !== undefined) entry.costUsd = (entry.costUsd ?? 0) + cost;
    run.byRole.set(role, entry);
  }
}

/** A small text table, readable in the `mastra dev` terminal. */
export function formatReport(report: RunCostReport): string {
  const usd = (n: number | null) => (n === null ? 'n/a' : `$${n.toFixed(4)}`);
  const row = (r: RoleUsage) =>
    `  ${r.role.padEnd(12)} ${String(r.calls).padStart(5)} ${String(r.inputTokens).padStart(9)} ${String(r.outputTokens).padStart(9)} ${usd(r.costUsd).padStart(10)}`;
  return [
    `Cost by agent role, feature ${report.featureId ?? '?'}, run ${report.factoryRunId ?? report.traceId}`,
    `  ${'role'.padEnd(12)} ${'calls'.padStart(5)} ${'in tok'.padStart(9)} ${'out tok'.padStart(9)} ${'cost'.padStart(10)}`,
    ...report.roles.map(row),
    row(report.total),
  ].join('\n');
}
