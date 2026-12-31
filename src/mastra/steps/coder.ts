import { createStep } from '@mastra/core/workflows';
import { appDir } from '../config';
import { commitChanges } from '../git/run-branch';
import { CoderAnswer } from '../schemas/handoffs';
import { CodeHandoff, RedHandoff } from '../schemas/run';
import { askAgent } from './ask-agent';

export const coderStep = createStep({
  id: 'coder',
  description: 'The coder agent changes src/ to make the failing tests pass.',
  inputSchema: RedHandoff,
  outputSchema: CodeHandoff,
  execute: async ({ inputData, mastra, abortSignal, tracingContext }) => {
    const { app, branch, spec, testSuite, red } = inputData;
    const answer = await askAgent(mastra, {
      agent: 'coderAgent',
      prompt: [
        `Build this FeatureSpec:\n\n${JSON.stringify(spec, null, 2)}`,
        `The new tests are in: ${testSuite.filesChanged.join(', ')}`,
        `They fail now:\n\n${red.failed.map(({ test, message }) => `- ${test}\n${message.slice(0, 600)}`).join('\n\n')}`,
      ].join('\n\n---\n\n'),
      schema: CoderAnswer,
      appDir: appDir(app, branch.dir),
      abortSignal,
      tracingContext,
    });
    const filesChanged = await commitChanges(branch, app, 'src', `feat(${app}): ${spec.title}`);
    if (filesChanged.length === 0) throw new Error('The coder agent finished without changing any code.');
    return { ...inputData, codeChange: { ...answer, filesChanged } };
  },
});
