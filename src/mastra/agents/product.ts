import { Agent } from '@mastra/core/agent';
import { AGENT_MODELS } from '../models';

/**
 * Turns a plain-English feature request into a FeatureSpec.
 * M0: defined and registered so it shows in Studio; no workflow step calls it yet.
 * M1: called through createStep(productAgent, { structuredOutput: { schema: FeatureSpec } }).
 */
export const productAgent = new Agent({
  id: 'product-agent',
  name: 'Product',
  description: 'Turns a feature request into user stories and numbered, testable acceptance criteria.',
  instructions: `You are the product manager for a small starter app.
Turn the feature request into a FeatureSpec:
- A kebab-case slug and a short title.
- The problem in one or two sentences.
- User stories in the form "As a ..., I want ..., so that ...".
- Numbered acceptance criteria (AC-1, AC-2, ...), each with given, when and then, each one testable by an automated UI or unit test.
- What is out of scope, and any risks.
Keep the scope small enough for one pull request. Do not design the UI or write code.`,
  model: AGENT_MODELS.product,
});
