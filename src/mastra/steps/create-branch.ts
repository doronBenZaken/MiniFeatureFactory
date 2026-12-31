import { createStep } from '@mastra/core/workflows';
import { runTests } from '../checks/checks';
import { createRunBranch } from '../git/run-branch';
import { BranchHandoff, SpecHandoff } from '../schemas/run';

export const createBranchStep = createStep({
  id: 'create-branch',
  description: 'Plain step: starts a branch for this run in its own folder, and checks that the app is healthy.',
  inputSchema: SpecHandoff,
  outputSchema: BranchHandoff,
  execute: async ({ inputData, runId }) => {
    const branch = await createRunBranch(inputData.spec.slug, runId);
    const { ok, report } = await runTests(inputData.app, branch.dir);
    if (!ok) {
      throw new Error(`The app's own tests already fail before any change, starting with: ${report.failed[0]?.test ?? 'unknown'}`);
    }
    return { ...inputData, branch, earlierAcTests: report.acCoverage };
  },
});
