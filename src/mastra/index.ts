import { Mastra } from '@mastra/core/mastra';
import { LibSQLStore } from '@mastra/libsql';
import { coderAgent } from './agents/coder';
import { productAgent } from './agents/product';
import { testingAgent } from './agents/testing';
import { createObservability } from './observability';
import { checkAppWorkflow } from './workflows/check-app';
import { featureFactoryWorkflow } from './workflows/feature-factory';

export const mastra = new Mastra({
  agents: { productAgent, testingAgent, coderAgent },
  workflows: { featureFactoryWorkflow, checkAppWorkflow },
  // Local SQLite file. Keeps suspended runs, so an approval gate can be resumed later.
  storage: new LibSQLStore({ id: 'mastra-storage', url: 'file:./mastra.db' }),
  // Tracing: one trace per workflow run, sent to Studio, the per-agent cost report and Langfuse.
  // See src/mastra/observability/ and docs/observability.md.
  observability: createObservability(),
});
