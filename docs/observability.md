# Observability

Every factory run is one trace. You can watch it live in Mastra Studio, send it to Langfuse, and get a cost table per agent at the end of the run. The code is in `src/mastra/observability/`.

## What a trace looks like

```
workflow run: feature-factory              featureId, factoryRunId, tags [feature-factory, app:todo]
├─ workflow step: product                  agentRole=product
│  └─ agent run: product-agent             agentRole=product
│     └─ llm: claude-haiku-5-5             tokens, cost, prompt, output
├─ workflow step: spec-approval-gate       agentRole=human    (the run suspends here; resume continues the same trace)
├─ workflow step: tests-first              agentRole=testing
├─ workflow step: coder                    agentRole=coder
└─ workflow step: run-checks               agentRole=checks
```

Mastra creates the spans for workflows, steps, agents, model calls and tools. The factory adds labels on top.

## Labels on every span

| Label | Example | Why |
| --- | --- | --- |
| `agentRole` | `coder` | Filter and group by agent. Comes from the nearest agent or step, mapped in `roles.ts`. |
| `featureId` | `let-users-add-a-due-date-to-a-todo-and-s` | A slug of the request, the same for every attempt at the feature. Pass `tracingOptions.metadata.featureId` to set your own. |
| `factoryRunId` | the workflow run id | Unique per attempt. Agent spans have their own `runId`, so this is the one id that joins a whole run. |
| `sessionId` | same as `featureId` | Langfuse groups traces by session, so all attempts at one feature sit together. |
| tags (root only) | `feature-factory`, `app:todo` | Quick filters in Studio and Langfuse. |
| `traceName` (root only) | `feature-factory: <featureId>` | Readable trace names in Langfuse. |

`FactorySpanTagger` adds them as a span processor, before any exporter runs, so Studio, Langfuse and the cost report all see the same labels. It reads everything from the trace, so runs started from Studio are labelled too.

## Where traces go

- **Studio** (`pnpm dev`, then the Observability tab): `MastraStorageExporter` writes spans to the local `mastra.db`. Always on.
- **Cost report**: `AgentCostExporter` adds up tokens and cost per role from the model generation spans, and logs a table each time a run ends or pauses at a gate (example numbers):

  ```
  Cost by agent role, feature let-users-add-a-due-date-to-a-todo-and-s, run 7c1f...
    role         calls    in tok   out tok       cost
    coder            4     38211      9120    $0.2514
    testing          1      8400      3100    $0.0717
    product          1      1200       640    $0.0044
    total            6     47811     12860    $0.3275
  ```

  Prices come from Mastra's own price list (`estimateModelCost`). `agentCostExporter.getReport(traceId)` returns the same data, for the run report (M3) and the token budget (M4).
- **Langfuse**: turned on when `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set. Model calls show as generations with tokens and cost. Filter by the `agentRole` metadata, the tags, or open a feature's session.
- **Redaction**: `SensitiveDataFilter` masks fields such as passwords, tokens and API keys in every span before export.

## Set up Langfuse

1. Create a free project at [Langfuse Cloud](https://cloud.langfuse.com), or [self-host it with Docker](https://langfuse.com/self-hosting).
2. In the project settings, create API keys.
3. Add them to `.env`:

   ```sh
   LANGFUSE_PUBLIC_KEY=pk-lf-...
   LANGFUSE_SECRET_KEY=sk-lf-...
   LANGFUSE_BASE_URL=https://cloud.langfuse.com   # or https://us.cloud.langfuse.com, or your own host
   ```

4. Run `pnpm dev`, start a `feature-factory` run, and open Tracing in Langfuse.

## Sampling

Every run is traced by default. The factory runs a few times a day and each run costs real money, so you want every trace. For high volume, set `TRACE_SAMPLE_RATE` (0 to 1). A resumed run keeps the sampling decision of the run it continues.

## Adding an agent

When a new agent or step arrives (reviewer, UX, docs), add its agent id and step id to `ROLE_BY_ENTITY` in `roles.ts`. Spans that match nothing are labelled `orchestrator`.

## Talking points

- **One workflow, one trace.** Because the factory is a workflow and not a free-form supervisor, a trace reads top to bottom like the pipeline, and a failed handoff shows up as a failed step with its Zod error.
- **Labels in one place.** A span processor labels spans once for every backend, instead of each step tagging itself. Adding an agent is one line in `roles.ts`.
- **Two ids on purpose.** `featureId` answers "how many attempts did this feature take, and what did they cost in total". `factoryRunId` answers "what happened in this attempt".
- **Cost per role, not per call.** The question that matters is which agent spends the money. The coder's build loop is usually the answer, which is why M2 caps it at 3 attempts.
- **Human gates stay in one trace.** A run that waits a day for spec approval still resumes into the same trace.
- **Next steps**: scorers on agent output (M4), turning bad traces into dataset items, and a token budget per run that reads `getReport()`.
