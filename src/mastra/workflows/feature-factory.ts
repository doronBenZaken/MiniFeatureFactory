import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { AppChecks, runAllChecks } from '../checks/checks';
import { AppName } from '../config';
import { CodeChange, FeatureSpec, TestSuite } from '../schemas/handoffs';
import { specApprovalGate } from '../steps/spec-approval-gate';
import { CodeHandoff, RequestInput, coderStep, productStep, testsFirstStep } from '../steps/stubs';

/**
 * The factory's backbone: one Mastra workflow with the agents as steps.
 * M0 shape (stubs stand in for the agents):
 *   product -> spec approval gate -> tests first -> coder -> run checks
 * Later milestones add confirmRed, the review loop (.dountil, MAX_ITERATIONS), UX, docs,
 * the final approval gate and openPullRequest. See the README's milestone list.
 */

export const FactoryResult = z.object({
  outcome: z.enum(['checked', 'rejected']),
  app: AppName,
  spec: FeatureSpec,
  notes: z.string().optional(),
  testSuite: TestSuite.optional(),
  codeChange: CodeChange.optional(),
  checks: AppChecks.optional(),
});
export type FactoryResult = z.infer<typeof FactoryResult>;

const runChecksStep = createStep({
  id: 'run-checks',
  description: 'Plain step: typecheck, lint, the whole Vitest suite and the git diff.',
  inputSchema: CodeHandoff,
  outputSchema: FactoryResult,
  execute: async ({ inputData }) => ({
    outcome: 'checked' as const,
    app: inputData.app,
    spec: inputData.spec,
    testSuite: inputData.testSuite,
    codeChange: inputData.codeChange,
    checks: await runAllChecks(inputData.app),
  }),
});

export const featureFactoryWorkflow = createWorkflow({
  id: 'feature-factory',
  description: 'Turns a feature request into a spec, tests, code and checks. Agent steps are stubs until M1.',
  inputSchema: RequestInput,
  outputSchema: FactoryResult,
})
  .then(productStep)
  .then(specApprovalGate)
  .then(testsFirstStep)
  .then(coderStep)
  .then(runChecksStep)
  .commit();
