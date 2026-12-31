import { createStep } from '@mastra/core/workflows';
import { appDir } from '../config';
import { commitChanges } from '../git/run-branch';
import { TestingAnswer } from '../schemas/handoffs';
import { BranchHandoff, TestsHandoff } from '../schemas/run';
import { askAgent } from './ask-agent';

export const testsFirstStep = createStep({
  id: 'tests-first',
  description: 'The testing agent writes failing tests from the acceptance criteria.',
  inputSchema: BranchHandoff,
  outputSchema: TestsHandoff,
  execute: async ({ inputData, mastra, abortSignal, tracingContext }) => {
    const { app, branch, spec } = inputData;
    const answer = await askAgent(mastra, {
      agent: 'testingAgent',
      prompt: `Write the failing tests for this FeatureSpec:\n\n${JSON.stringify(spec, null, 2)}`,
      schema: TestingAnswer,
      appDir: appDir(app, branch.dir),
      abortSignal,
      tracingContext,
    });
    const filesChanged = await commitChanges(branch, app, 'tests', `test(${app}): failing tests for ${spec.slug}`);
    if (filesChanged.length === 0) throw new Error('The testing agent finished without writing any tests.');
    const testsByAc: Record<string, string[]> = {};
    for (const { acId, name } of answer.tests) (testsByAc[acId] ??= []).push(name);
    return { ...inputData, testSuite: { filesChanged, testsByAc } };
  },
});
