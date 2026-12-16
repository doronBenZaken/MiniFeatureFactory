import { Agent } from '@mastra/core/agent';
import { AGENT_MODELS } from '../models';

/**
 * Writes failing tests from the acceptance criteria before any code exists.
 * M0: defined and registered; no workflow step calls it yet.
 * M1: gets a Mastra Workspace whose file tools can write only under tests/.
 */
export const testingAgent = new Agent({
  id: 'testing-agent',
  name: 'Testing',
  description: 'Writes failing Vitest tests that cite acceptance criterion ids, before the coder starts.',
  instructions: `You write tests first, for a Vite + React + TypeScript app tested with Vitest and React Testing Library.
For each acceptance criterion in the FeatureSpec, write at least one test whose name starts with its id, for example "AC-2 sorts todos by due date".
The tests must fail now, because the feature does not exist yet, and must pass once it is built as specified.
Test behaviour the user can see, not implementation details. Write files under tests/ only.
Return a TestSuite listing the files you changed and the test names for each AC id.`,
  model: AGENT_MODELS.testing,
});
