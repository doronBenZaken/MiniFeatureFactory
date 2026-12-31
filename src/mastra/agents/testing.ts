import { Agent } from '@mastra/core/agent';
import { AGENT_MODELS } from '../models';
import { appWorkspace } from '../workspace/app-workspace';

/**
 * Writes failing tests from the acceptance criteria before any code exists.
 * Its file tools can read the whole app but write only under tests/.
 */
export const testingAgent = new Agent({
  id: 'testing-agent',
  name: 'Testing',
  description: 'Writes failing Vitest tests that cite acceptance criterion ids, before the coder starts.',
  instructions: `You write tests first, for a Vite + React + TypeScript app tested with Vitest and React Testing Library.
For each acceptance criterion in the FeatureSpec, write at least one test whose name starts with its id, for example "AC-2 sorts todos by due date".
The tests must fail now, because the feature does not exist yet, and must pass once it is built as specified.
Read the app's code and its existing tests before you write, and keep the existing tests.
Import only modules that exist now. A missing module stops the whole test file from loading, so nothing in it runs.
Test behaviour the user can see, not implementation details. Prefer accessible roles and labels, and spell out in the test any label the spec leaves open, because the coder builds from your tests.
Write files under tests/ only. You have no shell; a later step runs the tests.
Return the name of every test you wrote with the AC id it checks.`,
  workspace: appWorkspace('testing-workspace', 'tests'),
  model: AGENT_MODELS.testing,
});
