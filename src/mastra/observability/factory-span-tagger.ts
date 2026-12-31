import type { AnySpan, SpanOutputProcessor } from '@mastra/core/observability';
import { slugify } from '../slug';
import { ORCHESTRATOR_ROLE, ROLE_BY_ENTITY } from './roles';

export const FACTORY_WORKFLOW_ID = 'feature-factory';

/**
 * Adds the factory's own labels to every span before it is exported, so all exporters
 * (Studio, Langfuse, the cost report) see the same ones:
 *
 * - `agentRole`: the role of the nearest agent or step that owns the span (see roles.ts).
 * - `featureId`: a slug of the feature request. Stable across attempts at the same feature.
 * - `factoryRunId`: the workflow run id. Unique per attempt. Agent spans carry their own
 *   `runId`, so this is the one id that joins every span of one factory run.
 * - `sessionId`: the feature id again. Langfuse groups traces with the same sessionId,
 *   so every attempt at one feature shows up as one Langfuse session.
 * - On the root span: tags `feature-factory` and `app:<name>`, and a readable `traceName`.
 *
 * It reads everything from the trace itself, so it also works for runs started in Studio,
 * where nobody passes tracingOptions.
 */
export class FactorySpanTagger implements SpanOutputProcessor {
  name = 'factory-span-tagger';

  process(span?: AnySpan): AnySpan | undefined {
    if (!span) return span;

    const root = rootOf(span);
    const labels: Record<string, unknown> = {};

    if (root.entityId === FACTORY_WORKFLOW_ID) {
      const input = root.input as { app?: string; request?: string } | undefined;
      const featureId = root.metadata?.featureId ?? (input?.request ? slugify(input.request) : undefined);
      const factoryRunId = root.metadata?.factoryRunId ?? root.metadata?.runId;
      Object.assign(labels, { featureId, factoryRunId, sessionId: featureId });

      if (span === root) {
        labels.traceName = featureId ? `${FACTORY_WORKFLOW_ID}: ${featureId}` : FACTORY_WORKFLOW_ID;
        const tags = new Set([...(span.tags ?? []), FACTORY_WORKFLOW_ID]);
        if (input?.app) tags.add(`app:${input.app}`);
        span.tags = [...tags];
      }
    }

    // Ids passed by the caller in tracingOptions.metadata win over the derived ones.
    // The role is always derived: a child span can inherit its parent's metadata, and its role may differ.
    span.metadata = { ...dropUndefined(labels), ...span.metadata, agentRole: roleOf(span) };
    return span;
  }

  async shutdown(): Promise<void> {}
}

function rootOf(span: AnySpan): AnySpan {
  let current = span;
  while (current.parent) current = current.parent;
  return current;
}

/** Walks up from the span to the nearest agent or workflow step with a known role. */
export function roleOf(span: AnySpan): string {
  for (let current: AnySpan | undefined = span; current; current = current.parent) {
    const role = current.entityId ? ROLE_BY_ENTITY[current.entityId] : undefined;
    if (role) return role;
  }
  return ORCHESTRATOR_ROLE;
}

function dropUndefined(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}
