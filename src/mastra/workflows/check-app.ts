import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import {
  AppChecks,
  CommandCheck,
  DiffCheck,
  TestCheck,
  getDiff,
  runLint,
  runTests,
  runTypecheck,
  summarizeChecks,
} from '../checks/checks';
import { AppName } from '../config';

/**
 * M0's "done" check: run typecheck, lint, the Vitest suite and the git diff for one
 * starter app from Studio, and report the results. No model is involved.
 */

const CheckAppInput = z.object({ app: AppName });

const typecheckStep = createStep({
  id: 'typecheck',
  description: 'Runs tsc --noEmit in the app.',
  inputSchema: CheckAppInput,
  outputSchema: CommandCheck,
  execute: ({ inputData }) => runTypecheck(inputData.app),
});

const lintStep = createStep({
  id: 'lint',
  description: 'Runs ESLint in the app.',
  inputSchema: CheckAppInput,
  outputSchema: CommandCheck,
  execute: ({ inputData }) => runLint(inputData.app),
});

const testsStep = createStep({
  id: 'tests',
  description: 'Runs the whole Vitest suite with the JSON reporter and parses it into a TestReport.',
  inputSchema: CheckAppInput,
  outputSchema: TestCheck,
  execute: ({ inputData }) => runTests(inputData.app),
});

const diffStep = createStep({
  id: 'diff',
  description: "Shows the app's changes on this branch against the base branch.",
  inputSchema: CheckAppInput,
  outputSchema: DiffCheck,
  execute: ({ inputData }) => getDiff(inputData.app),
});

const summarizeStep = createStep({
  id: 'summarize',
  description: 'Combines the four checks into one result.',
  inputSchema: z.object({
    typecheck: CommandCheck,
    lint: CommandCheck,
    tests: TestCheck,
    diff: DiffCheck,
  }),
  outputSchema: AppChecks,
  execute: async ({ inputData }) => summarizeChecks(inputData),
});

export const checkAppWorkflow = createWorkflow({
  id: 'check-app',
  description: 'Runs typecheck, lint, tests and the git diff for one starter app.',
  inputSchema: CheckAppInput,
  outputSchema: AppChecks,
})
  .parallel([typecheckStep, lintStep, testsStep, diffStep])
  .then(summarizeStep)
  .commit();
