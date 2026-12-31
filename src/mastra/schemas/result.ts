import { z } from 'zod';
import { AppChecks } from '../checks/checks';
import { AppName } from '../config';
import { CodeChange, FeatureSpec, TestSuite } from './handoffs';
import { CodeHandoff } from './run';

export const CheckedHandoff = CodeHandoff.extend({ checks: AppChecks });

/** How a feature-factory run ends. `checked` means it stopped at a local branch, without a pull request. */
export const FactoryResult = z.object({
  outcome: z.enum(['pull-request', 'checked', 'rejected']),
  app: AppName,
  spec: FeatureSpec,
  notes: z.string().optional(),
  testSuite: TestSuite.optional(),
  codeChange: CodeChange.optional(),
  checks: AppChecks.optional(),
  branch: z.string().optional(),
  pullRequestUrl: z.string().optional(),
});
export type FactoryResult = z.infer<typeof FactoryResult>;
