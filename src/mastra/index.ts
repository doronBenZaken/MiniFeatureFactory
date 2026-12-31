import { Mastra } from '@mastra/core/mastra';
import { LibSQLStore } from '@mastra/libsql';
import { coderAgent } from './agents/coder';
import { productAgent } from './agents/product';
import { testingAgent } from './agents/testing';
import { officeRoutes } from './office/routes';
import { checkAppWorkflow } from './workflows/check-app';
import { featureFactoryWorkflow } from './workflows/feature-factory';

export const mastra = new Mastra({
  agents: { productAgent, testingAgent, coderAgent },
  workflows: { featureFactoryWorkflow, checkAppWorkflow },
  // Live state and chat for the 3D office in office/.
  server: { apiRoutes: officeRoutes },
  // Local SQLite file. Keeps suspended runs, so an approval gate can be resumed later.
  storage: new LibSQLStore({ id: 'mastra-storage', url: 'file:./mastra.db' }),
});
