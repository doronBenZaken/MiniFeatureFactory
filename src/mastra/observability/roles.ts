/**
 * Which factory role owns each agent and workflow step.
 * This is the one place to update when an agent or step is added (UX, reviewer, docs in later milestones).
 * Every span in a trace gets `metadata.agentRole` from this map, so traces, token counts and cost
 * can be filtered and grouped by role in Studio and Langfuse.
 */
export const ROLE_BY_ENTITY: Record<string, AgentRole> = {
  // Agents (Agent ids)
  'product-agent': 'product',
  'testing-agent': 'testing',
  'coder-agent': 'coder',
  // Workflow steps (step ids)
  product: 'product',
  'spec-approval-gate': 'human',
  'tests-first': 'testing',
  coder: 'coder',
  'run-checks': 'checks',
};

export type AgentRole =
  | 'product'
  | 'ux'
  | 'testing'
  | 'coder'
  | 'reviewer'
  | 'docs'
  /** A human approval gate */
  | 'human'
  /** Plain, deterministic steps: typecheck, lint, tests, diff */
  | 'checks';

/** Spans with no agent or step above them, such as the workflow run itself. */
export const ORCHESTRATOR_ROLE = 'orchestrator';
