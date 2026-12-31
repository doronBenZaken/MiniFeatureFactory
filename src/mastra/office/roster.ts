import type { Role, StageState } from './protocol';

/**
 * Maps the feature-factory workflow onto people in the office.
 * When a milestone adds a step, add it here with its role and remove the role from JOINS.
 */
export const STAGES: readonly (Pick<StageState, 'id' | 'label' | 'role'> & { activity: string })[] = [
  { id: 'product', label: 'Spec', role: 'product', activity: 'Writing the spec' },
  { id: 'spec-approval-gate', label: 'Your approval', role: 'product', activity: 'Waiting for your approval' },
  { id: 'create-branch', label: 'Branch', role: 'testing', activity: 'Setting up a branch for this run' },
  { id: 'tests-first', label: 'Tests first', role: 'testing', activity: 'Writing failing tests' },
  { id: 'confirm-red', label: 'Confirm they fail', role: 'testing', activity: 'Checking that the new tests fail' },
  { id: 'coder', label: 'Code', role: 'coder', activity: 'Making the tests pass' },
  { id: 'run-checks', label: 'Checks', role: 'testing', activity: 'Running typecheck, lint and tests' },
  { id: 'open-pull-request', label: 'Pull request', role: 'coder', activity: 'Opening the draft pull request' },
];

/** Team members with no workflow step yet, and the README milestone that adds them. */
export const JOINS: Partial<Record<Role, string>> = {
  ux: 'Joins the workflow in M3',
  reviewer: 'Joins the workflow in M2',
  docs: 'Joins the workflow in M3',
};

/** Roles you can chat with freely, and the key they are registered under in the Mastra instance. */
export const CHAT_AGENTS = {
  product: 'productAgent',
  testing: 'testingAgent',
  coder: 'coderAgent',
} as const satisfies Partial<Record<Role, string>>;
