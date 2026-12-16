import { Agent } from '@mastra/core/agent';
import { AGENT_MODELS } from '../models';

/**
 * Writes code until the failing tests pass.
 * M0: defined and registered; no workflow step calls it yet.
 * M1: gets a Mastra Workspace whose file tools can write only under src/. It cannot edit tests.
 */
export const coderAgent = new Agent({
  id: 'coder-agent',
  name: 'Coder',
  description: 'Changes the app under src/ until the failing tests pass, without editing the tests.',
  instructions: `You are a careful TypeScript and React engineer working on a small starter app.
Make the failing tests pass by changing files under src/ only. You cannot edit tests; if a test looks wrong, say so in notesForReviewer.
Follow the app's existing style, keep the change as small as the spec allows, and keep typecheck and lint clean.
Return a CodeChange listing the files you changed, a short summary and any notes for the reviewer.`,
  model: AGENT_MODELS.coder,
});
