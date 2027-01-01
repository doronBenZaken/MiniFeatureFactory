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

## The 3D office

```sh
pnpm office            # Mastra server and the office together, at http://localhost:4120
pnpm office:sample     # the office alone on scripted sample data, with three apps and the full team
```

Every app in `STARTER_APPS` gets a glass room with its own six-person team, and all teams share one dining and chill room. Agents walk to their desks when a run needs them and go back on a break when their part is done. Send a feature request in the chat to start a `feature-factory` run, approve or reject the spec there, or click an agent to talk to that one.

- **It shows real runs.** `src/mastra/office/` reads the workflow's own stream events and sends each change to the page over server-sent events. A spec that was waiting when the server stopped is waiting again after a restart. Runs started in Studio don't show while they run.
- **It doesn't pretend.** Agents with no workflow step yet stay on their break and say which milestone adds them. Steps that finish in milliseconds stay on screen for a few seconds so you can follow them.
- **Talking to one agent** calls its Mastra agent, so it needs `ANTHROPIC_API_KEY`. Requests, approvals and status work without it.
- **Adding an app** to `STARTER_APPS` adds its room. Adding a workflow step means adding it to `src/mastra/office/roster.ts`.

All models are drawn in code with three.js, so there are no asset files. The idea of a cutaway office for agents comes from open source projects such as [Claw3D](https://github.com/iamlukethedev/Claw3D), [agent-floor](https://github.com/develop212/agent-floor), [agent-office-3d](https://github.com/vitormenoli/agent-office-3d) and [cubefarm](https://github.com/leonvanzyl/cubefarm). No code was copied from them.

Every push to `main` that changes the office also publishes it on sample data at https://doronbenzaken.github.io/MiniFeatureFactory/office/, next to the todo app (`.github/workflows/deploy-pages.yml`). That copy has no server behind it: the team is scripted and no AI runs.

## How it is built

- **One workflow, not a supervisor.** The path from request to pull request is known in advance, so a `createWorkflow` pipeline keeps runs predictable, auditable and cheap to cap. Each agent becomes a step.
- **Typed handoffs.** Steps pass Zod-checked objects (`FeatureSpec`, `TestSuite`, `CodeChange`, `TestReport`), never free text. See `src/mastra/schemas/handoffs.ts`.
- **Tests first.** The testing agent writes failing tests from the acceptance criteria before any code exists, and the coder can't edit tests, so it can't pass by weakening them.
- **No shell for agents.** Typecheck, lint, tests and the diff run as plain workflow steps (`src/mastra/checks/`), and agents get their results as data.
- **Human gates.** Approval steps call `suspend()` and continue on `run.resume()`, with runs kept in a local LibSQL (SQLite) file.
- **Claude models through Mastra's model router.** Model names live in `src/mastra/models.ts`, so switching a model or provider is a one-line change.

## Layout

```
src/mastra/
  index.ts              Mastra instance: agents, workflows, storage
  models.ts             model choice per agent
  config.ts             starter app list, repo root, loop limit
  agents/               product, testing, coder (instructions and models)
  schemas/handoffs.ts   Zod contracts between steps
  checks/               typecheck, lint, Vitest JSON report, git diff
  steps/                spec approval gate and the M0 agent stubs
  workflows/            feature-factory and check-app
  office/               live state and chat for the 3D office
office/                 the 3D office page (Vite, React, three.js)
tests/                  tests for the factory itself
apps/todo/              starter app the agents change (Vite, React, Vitest)
```

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Mastra Studio and API on port 4111 |
| `pnpm office` | Mastra server plus the 3D office on port 4120 |
| `pnpm office:sample` | the 3D office on sample data, no server needed |
| `pnpm check` | everything below, plus the office's and each starter app's own checks |
| `pnpm typecheck` | `tsc --noEmit` for the factory |
| `pnpm lint` | ESLint for the whole repo |
| `pnpm test` | factory tests (schemas, report parsing, both workflows) |
| `pnpm test:apps` | each starter app's tests |

## Environment

| Variable | Needed from | What for |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | M1 | Claude models for the agents |
| `GITHUB_TOKEN` | M1 | Fine-grained token for this repo only, with Contents and Pull requests set to read and write, so the factory can push a branch and open a pull request |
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
