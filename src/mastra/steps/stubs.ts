import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { AppName } from '../config';
import { CodeChange, FeatureSpec, TestSuite } from '../schemas/handoffs';

/**
 * Stand-ins for the agent steps, so the workflow's shape, schemas and approval gate
 * can be run and tested before there is an API key. Each one returns a valid,
 * clearly labelled placeholder. M1 replaces them with agent steps:
 *   createStep(productAgent, { structuredOutput: { schema: FeatureSpec } })
 */

export const RequestInput = z.object({
  app: AppName,
  request: z.string().min(10, 'Describe the feature in a sentence'),
});

export const SpecHandoff = z.object({ app: AppName, request: z.string(), spec: FeatureSpec });
export const TestsHandoff = SpecHandoff.extend({ testSuite: TestSuite });
export const CodeHandoff = TestsHandoff.extend({ codeChange: CodeChange });

export const STUB_NOTE = 'Placeholder from the M0 stub. The real agent runs from M1.';

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'feature';
}

export const productStep = createStep({
  id: 'product',
  description: 'STUB until M1: the product agent turns the request into a FeatureSpec.',
  inputSchema: RequestInput,
  outputSchema: SpecHandoff,
  execute: async ({ inputData }) => ({
    ...inputData,
    spec: {
      slug: slugify(inputData.request),
      title: inputData.request.slice(0, 80),
      problem: inputData.request,
      userStories: [`As a user of the ${inputData.app} app, I want this: ${inputData.request}`],
      acceptanceCriteria: [
        {
          id: 'AC-1',
          given: `the ${inputData.app} app`,
          when: 'the feature is used',
          then: 'it behaves as the request describes',
        },
      ],
      outOfScope: [],
      risks: [STUB_NOTE],
    },
  }),
});

export const testsFirstStep = createStep({
  id: 'tests-first',
  description: 'STUB until M1: the testing agent writes failing tests from the acceptance criteria.',
  inputSchema: SpecHandoff,
  outputSchema: TestsHandoff,
  execute: async ({ inputData }) => ({
    ...inputData,
    testSuite: { filesChanged: [], testsByAc: {} },
  }),
});

export const coderStep = createStep({
  id: 'coder',
  description: 'STUB until M1: the coder agent changes src/ until the failing tests pass.',
  inputSchema: TestsHandoff,
  outputSchema: CodeHandoff,
  execute: async ({ inputData }) => ({
    ...inputData,
    codeChange: { filesChanged: [], summary: STUB_NOTE, notesForReviewer: [] },
  }),
});
