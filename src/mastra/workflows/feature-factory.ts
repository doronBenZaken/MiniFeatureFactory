import { createStep, createWorkflow } from '@mastra/core/workflows';
import { runAllChecks } from '../checks/checks';
import { CheckedHandoff, FactoryResult } from '../schemas/result';
import { CodeHandoff, RequestInput } from '../schemas/run';
import { coderStep } from '../steps/coder';
import { confirmRedStep } from '../steps/confirm-red';
import { createBranchStep } from '../steps/create-branch';
import { openPullRequestStep } from '../steps/open-pull-request';
import { productStep } from '../steps/product';
import { specApprovalGate } from '../steps/spec-approval-gate';
import { testsFirstStep } from '../steps/tests-first';

/**
 * The factory's backbone: one Mastra workflow with the agents as steps.
 *   product -> spec approval gate -> create branch -> tests first -> confirm red
 *     -> coder -> run checks -> open pull request
 * Later milestones add the review loop (.dountil, MAX_ITERATIONS), UX, docs and the final
 * approval gate. See the README's milestone list.
 */

const runChecksStep = createStep({
  id: 'run-checks',
  description: 'Plain step: typecheck, lint, the whole Vitest suite and the git diff.',
  inputSchema: CodeHandoff,
  outputSchema: CheckedHandoff,
  execute: async ({ inputData }) => ({
    ...inputData,
    checks: await runAllChecks(inputData.app, { root: inputData.branch.dir, base: inputData.branch.baseSha }),
  }),
});

export const featureFactoryWorkflow = createWorkflow({
  id: 'feature-factory',
  description: 'Turns a feature request into a spec, failing tests, code, checks and a draft pull request.',
  inputSchema: RequestInput,
  outputSchema: FactoryResult,
})
  .then(productStep)
  .then(specApprovalGate)
  .then(createBranchStep)
  .then(testsFirstStep)
  .then(confirmRedStep)
  .then(coderStep)
  .then(runChecksStep)
  .then(openPullRequestStep)
  .commit();
