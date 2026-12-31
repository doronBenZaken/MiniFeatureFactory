import { z } from 'zod';
import { AppName } from '../config';
import { AcId, CodeChange, FeatureSpec, TestReport, TestSuite } from './handoffs';

/** What each workflow step hands to the next. Every step adds its own part. */

export const RequestInput = z.object({
  app: AppName,
  request: z.string().min(10, 'Describe the feature in a sentence'),
});

export const SpecHandoff = z.object({ app: AppName, request: z.string(), spec: FeatureSpec });
export type SpecHandoff = z.infer<typeof SpecHandoff>;

/** The run's own git branch, checked out in its own folder so your checkout is never touched. */
export const RunBranch = z.object({
  name: z.string(),
  /** Absolute path of the worktree. */
  dir: z.string(),
  /** Commit the branch started from. The final diff is taken against it. */
  baseSha: z.string(),
});
export type RunBranch = z.infer<typeof RunBranch>;

export const BranchHandoff = SpecHandoff.extend({
  branch: RunBranch,
  /** AC tests the app already had. Ids restart at AC-1 for each feature, so these must not count. */
  earlierAcTests: z.record(AcId, z.array(z.string())),
});
export const TestsHandoff = BranchHandoff.extend({ testSuite: TestSuite });
export const RedHandoff = TestsHandoff.extend({
  red: TestReport,
  /** Criteria whose new tests all pass before any code is written. Shown in the pull request. */
  alreadyPassing: z.array(AcId),
});
export const CodeHandoff = RedHandoff.extend({ codeChange: CodeChange });
