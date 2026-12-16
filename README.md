# MiniFeatureFactory

A multi-agent feature factory built with [Mastra](https://mastra.ai): AI agents that turn a feature request into tested code and a pull request.

You type a request such as "Let users add a due date to a todo and sort by it". A product agent writes a spec, you approve it, a testing agent writes failing tests first, a coder agent makes them pass, and the factory opens a pull request. Everything runs as one Mastra workflow you can watch in Mastra Studio.

**Status: M0 (setup).** The project, the starter todo app, the deterministic checks and the workflow skeleton are in place. The agent steps are stubs until M1, so nothing here needs an API key yet.

## Setup

You need Node.js 22.13 or newer and pnpm 10 (`corepack enable` sets up the version in `package.json`).

```sh
pnpm install
cp .env.example .env   # fill in keys when you reach M1; .env is git-ignored
pnpm check             # typecheck, lint and tests for the factory and the starter apps
pnpm dev               # Mastra Studio at http://localhost:4111
```

### Try it in Studio

- **check-app**: run it with `{ "app": "todo" }`. It runs typecheck, lint, the Vitest suite and the git diff for the todo app in parallel, and reports the results as typed data.
- **feature-factory**: run it with an `app` and a `request`. It pauses at the spec approval gate. Resume the `spec-approval-gate` step with `{ "decision": "approve" }` to continue to the checks, or `{ "decision": "reject", "notes": "..." }` to end the run cleanly.

The agents (product, testing, coder) are listed under Agents. Chatting with them needs `ANTHROPIC_API_KEY`.

## How it is built

- **One workflow, not a supervisor.** The path from request to pull request is known in advance, so a `createWorkflow` pipeline keeps runs predictable, auditable and cheap to cap. Each agent becomes a step.
- **Typed handoffs.** Steps pass Zod-checked objects (`FeatureSpec`, `TestSuite`, `CodeChange`, `TestReport`), never free text. See `src/mastra/schemas/handoffs.ts`.
- **Tests first.** The testing agent writes failing tests from the acceptance criteria before any code exists, and the coder can't edit tests, so it can't pass by weakening them.
- **No shell for agents.** Typecheck, lint, tests and the diff run as plain workflow steps (`src/mastra/checks/`), and agents get their results as data.
- **Human gates.** Approval steps call `suspend()` and continue on `run.resume()`, with runs kept in a local LibSQL (SQLite) file.
- **Traced end to end.** Each run is one trace in Studio and, with keys set, in Langfuse. Every span is labelled with its agent role, feature id and run id, and each run logs its tokens and cost per agent. See [docs/observability.md](docs/observability.md).
- **Claude models through Mastra's model router.** Model names live in `src/mastra/models.ts`, so switching a model or provider is a one-line change.

## Layout

```
src/mastra/
  index.ts              Mastra instance: agents, workflows, storage, observability
  models.ts             model choice per agent
  config.ts             starter app list, repo root, loop limit
  agents/               product, testing, coder (instructions and models)
  schemas/handoffs.ts   Zod contracts between steps
  checks/               typecheck, lint, Vitest JSON report, git diff
  observability/        tracing setup, span labels, per-agent cost report, Langfuse
  steps/                spec approval gate and the M0 agent stubs
  workflows/            feature-factory and check-app
docs/                   observability guide
tests/                  tests for the factory itself
apps/todo/              starter app the agents change (Vite, React, Vitest)
```

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Mastra Studio and API on port 4111 |
| `pnpm check` | everything below, plus each starter app's own checks |
| `pnpm typecheck` | `tsc --noEmit` for the factory |
| `pnpm lint` | ESLint for the whole repo |
| `pnpm test` | factory tests (schemas, report parsing, both workflows, tracing) |
| `pnpm test:apps` | each starter app's tests |

## Environment

| Variable | Needed from | What for |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | M1 | Claude models for the agents |
| `GITHUB_TOKEN` | M1 | Fine-grained token for this repo only, with Contents and Pull requests set to read and write, so the factory can push a branch and open a pull request |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | optional | Send traces to Langfuse as well as Studio |
| `TRACE_SAMPLE_RATE` | optional | Share of runs to trace, 0 to 1 (default: every run) |
| `BASE_BRANCH` | optional | Branch the diff check compares against (default `main`) |

## Milestones

Each milestone ends with something you can demo.

- **M0, setup (this).** Mastra project, Studio, the todo starter app with passing tests, plain steps for typecheck, lint, tests and diff, the typed handoff schemas, and the workflow skeleton with stub agent steps and a working spec approval gate.
- **M1, MVP.** Needs the API key and GitHub token. Product, testing and coder agents become real steps with structured output; the testing agent writes failing tests first and a plain step confirms they fail; a branch per run; a Mastra Workspace with path limits (testing writes only `tests/`, coder only `src/`); ends with a draft pull request.
- **M2, quality loop.** A reviewer agent, the `.dountil()` build loop capped at 3 attempts, a loop outcome gate, and per-run memory for the coder.
- **M3, full team.** UX designer and docs alignment agents (RAG over `docs/`), a final approval gate before the pull request opens, and the run report as the PR body.
- **M4, measure it.** Four more starter apps, scorers, a 10-request golden dataset, LLM-judge calibration, a token budget per run, and an experiment comparing two models or prompts on score and cost.
- **M5, stretch.** Expose the factory as an MCP tool, start new attempts from PR review comments, a supervisor "chat with the factory" agent, or a remote sandbox.

The factory never merges. It opens a pull request, and merging stays with you.
