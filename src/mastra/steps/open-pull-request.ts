import { createStep } from '@mastra/core/workflows';
import { openDraftPullRequest, removeWorktree } from '../git/run-branch';
import { pullRequestBody } from '../git/pull-request-body';
import { CheckedHandoff, FactoryResult } from '../schemas/result';

export const openPullRequestStep = createStep({
  id: 'open-pull-request',
  description: 'Plain step: pushes the branch and opens a draft pull request, with failed checks shown at the top.',
  inputSchema: CheckedHandoff,
  outputSchema: FactoryResult,
  execute: async ({ inputData }) => {
    const { app, branch, checks, codeChange, spec, testSuite } = inputData;
    const result = { app, spec, testSuite, codeChange, checks, branch: branch.name };
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      await removeWorktree(branch);
      return {
        ...result,
        outcome: 'checked' as const,
        notes: `GITHUB_TOKEN is not set, so there is no pull request. The work is on the local branch ${branch.name}.`,
      };
    }
    const pullRequestUrl = await openDraftPullRequest(
      branch,
      { title: spec.title, body: pullRequestBody(inputData, checks) },
      token,
    );
    await removeWorktree(branch);
    return { ...result, outcome: 'pull-request' as const, pullRequestUrl };
  },
});
