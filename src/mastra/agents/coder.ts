import { Agent } from '@mastra/core/agent';
import { AGENT_MODELS } from '../models';
import { appWorkspace } from '../workspace/app-workspace';

/**
 * Writes code until the failing tests pass.
 * Its file tools can read the whole app but write only under src/, so it cannot edit tests.
 */
export const coderAgent = new Agent({
  id: 'coder-agent',
  name: 'Coder',
  description: 'Changes the app under src/ until the failing tests pass, without editing the tests.',
  instructions: `You are a careful TypeScript and React engineer working on a small starter app.
Make the failing tests pass by changing files under src/ only. You cannot edit tests; if a test looks wrong, say so in notesForReviewer.
Follow the app's existing style, keep the change as small as the spec allows, and keep typecheck and lint clean.
Read the failing tests and the code they touch before you change anything. You have no shell; a later step runs typecheck, lint and every test, so check your own work by reading it.
Return a short summary of the change and any notes for the reviewer.`,
  workspace: appWorkspace('coder-workspace', 'src'),
  model: AGENT_MODELS.coder,
});
