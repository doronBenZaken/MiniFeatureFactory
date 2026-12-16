import { Agent } from '@mastra/core/agent';
import { Mastra } from '@mastra/core/mastra';
import type { AnyExportedSpan, TracingEvent } from '@mastra/core/observability';
import { SpanType, TracingEventType } from '@mastra/core/observability';
import { createMockModel } from '@mastra/core/test-utils/llm-mock';
import { createStep, createWorkflow } from '@mastra/core/workflows';
import { BaseExporter, Observability } from '@mastra/observability';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AgentCostExporter,
  FactorySpanTagger,
  formatReport,
  langfuseConfigured,
  samplingFromEnv,
} from '../src/mastra/observability';
import { featureFactoryWorkflow } from '../src/mastra/workflows/feature-factory';

/** Keeps every ended span in memory, as exporters see them after the span processors. */
class CaptureExporter extends BaseExporter {
  name = 'capture';
  spans: AnyExportedSpan[] = [];
  protected async _exportTracingEvent(event: TracingEvent): Promise<void> {
    if (event.type === TracingEventType.SPAN_ENDED) this.spans.push(event.exportedSpan);
  }
}

function setup(workflows: Record<string, ReturnType<typeof createWorkflow>>, agents: Record<string, Agent> = {}) {
  const capture = new CaptureExporter();
  // Fake price: $1 per million input tokens, $2 per million output tokens.
  const cost = new AgentCostExporter({
    logReports: false,
    price: ({ usage }) => ((usage.inputTokens ?? 0) * 1 + (usage.outputTokens ?? 0) * 2) / 1_000_000,
  });
  const mastra = new Mastra({
    agents,
    workflows,
    observability: new Observability({
      configs: {
        default: {
          serviceName: 'test',
          exporters: [capture, cost],
          spanOutputProcessors: [new FactorySpanTagger()],
        },
      },
    }),
  });
  return { mastra, capture, cost };
}

/**
 * A two-agent stand-in for the factory, until M1 makes the real steps call agents.
 * Same workflow id, step ids and agent ids as the real factory. Mock models report
 * 10 input and 20 output tokens per call.
 */
function miniFactory() {
  const mockAgent = (id: string) =>
    new Agent({ id, name: id, instructions: 'test', model: createMockModel({ mockText: 'ok', version: 'v2' }) as never });
  const io = z.object({ app: z.string(), request: z.string() });
  const agentStep = (id: string, agentKey: string, calls: number) =>
    createStep({
      id,
      inputSchema: io,
      outputSchema: io,
      execute: async ({ inputData, mastra, tracingContext }) => {
        for (let i = 0; i < calls; i++) await mastra.getAgent(agentKey).generate('go', { tracingContext });
        return inputData;
      },
    });
  const workflow = createWorkflow({ id: 'feature-factory', inputSchema: io, outputSchema: io })
    .then(agentStep('product', 'productAgent', 1))
    .then(agentStep('coder', 'coderAgent', 2))
    .commit();
  return setup({ workflow }, { productAgent: mockAgent('product-agent'), coderAgent: mockAgent('coder-agent') });
}

const inputData = { app: 'todo' as const, request: 'Let users add a due date to a todo and sort by it.' };
const featureId = 'let-users-add-a-due-date-to-a-todo-and-s';

describe('factory span tagger', () => {
  it('labels every span with its agent role, the feature id and the factory run id', async () => {
    const { mastra, capture } = miniFactory();
    const run = await mastra.getWorkflow('workflow').createRun();
    await run.start({ inputData });

    const spans = capture.spans;
    const root = spans.find((s) => s.isRootSpan)!;
    expect(root.type).toBe(SpanType.WORKFLOW_RUN);
    expect(root.tags).toEqual(expect.arrayContaining(['feature-factory', 'app:todo']));
    expect(root.metadata).toMatchObject({ traceName: `feature-factory: ${featureId}`, agentRole: 'orchestrator' });

    for (const span of spans) {
      expect(span.traceId).toBe(root.traceId);
      expect(span.metadata).toMatchObject({ featureId, sessionId: featureId, factoryRunId: run.runId });
    }

    const generations = spans.filter((s) => s.type === SpanType.MODEL_GENERATION);
    expect(generations.map((s) => s.metadata?.agentRole).sort()).toEqual(['coder', 'coder', 'product']);
    const steps = spans.filter((s) => s.type === SpanType.WORKFLOW_STEP);
    expect(Object.fromEntries(steps.map((s) => [s.entityId, s.metadata?.agentRole]))).toEqual({
      product: 'product',
      coder: 'coder',
    });
  });

  it('keeps ids passed in tracingOptions', async () => {
    const { mastra, capture } = miniFactory();
    const run = await mastra.getWorkflow('workflow').createRun();
    await run.start({ inputData, tracingOptions: { metadata: { featureId: 'due-dates' } } });

    for (const span of capture.spans) expect(span.metadata?.featureId).toBe('due-dates');
  });

  it('keeps one trace across the spec approval gate, for a run started from Studio', async () => {
    const { mastra, capture } = setup({ featureFactoryWorkflow });
    const run = await mastra.getWorkflow('featureFactoryWorkflow').createRun();
    await run.start({ inputData });
    await run.resume({ step: 'spec-approval-gate', resumeData: { decision: 'reject', notes: 'Too big' } });

    expect(new Set(capture.spans.map((s) => s.traceId)).size).toBe(1);
    const gate = capture.spans.find((s) => s.entityId === 'spec-approval-gate');
    expect(gate?.metadata).toMatchObject({ agentRole: 'human', featureId, factoryRunId: run.runId });
  });
});

describe('agent cost exporter', () => {
  it('adds up tokens and cost per agent role for a run', async () => {
    const { mastra, capture, cost } = miniFactory();
    const run = await mastra.getWorkflow('workflow').createRun();
    await run.start({ inputData });

    const traceId = capture.spans[0]!.traceId;
    const report = cost.getReport(traceId)!;
    expect(report).toMatchObject({ featureId, factoryRunId: run.runId });
    // Sorted by cost, highest first. Each call: 10 in, 20 out, $0.00005.
    expect(report.roles).toEqual([
      { role: 'coder', calls: 2, inputTokens: 20, outputTokens: 40, costUsd: expect.closeTo(0.0001, 10) },
      { role: 'product', calls: 1, inputTokens: 10, outputTokens: 20, costUsd: expect.closeTo(0.00005, 10) },
    ]);
    expect(report.total).toMatchObject({ calls: 3, inputTokens: 30, outputTokens: 60 });
    expect(report.total.costUsd).toBeCloseTo(0.00015, 10);
    expect(formatReport(report)).toContain('coder');
  });

  it('reports cost as n/a when a model has no known price', async () => {
    const exporter = new AgentCostExporter({ logReports: false, price: () => undefined });
    const span = {
      traceId: 't1',
      type: SpanType.MODEL_GENERATION,
      isRootSpan: false,
      metadata: { agentRole: 'coder' },
      attributes: { provider: 'x', model: 'y', usage: { inputTokens: 5, outputTokens: 7 } },
    } as unknown as AnyExportedSpan;
    await exporter.exportTracingEvent({ type: TracingEventType.SPAN_ENDED, exportedSpan: span });

    const report = exporter.getReport('t1')!;
    expect(report.total).toMatchObject({ calls: 1, inputTokens: 5, outputTokens: 7, costUsd: null });
    expect(formatReport(report)).toContain('n/a');
  });
});

describe('observability config', () => {
  it('traces every run unless TRACE_SAMPLE_RATE says otherwise', () => {
    expect(samplingFromEnv(undefined)).toEqual({ type: 'always' });
    expect(samplingFromEnv('1')).toEqual({ type: 'always' });
    expect(samplingFromEnv('0.1')).toEqual({ type: 'ratio', probability: 0.1 });
    expect(samplingFromEnv('0')).toEqual({ type: 'never' });
    expect(() => samplingFromEnv('lots')).toThrow(/TRACE_SAMPLE_RATE/);
  });

  it('turns Langfuse on only when both keys are set', () => {
    expect(langfuseConfigured({})).toBe(false);
    expect(langfuseConfigured({ LANGFUSE_PUBLIC_KEY: 'pk' })).toBe(false);
    expect(langfuseConfigured({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' })).toBe(true);
  });
});
