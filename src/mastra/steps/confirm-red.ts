import { createStep } from '@mastra/core/workflows';
import { runTests } from '../checks/checks';
import type { FeatureSpec, TestReport } from '../schemas/handoffs';
import { RedHandoff, TestsHandoff } from '../schemas/run';

/**
 * Decides whether the new tests really are failing tests for this spec. Throws when a criterion
 * has no test or when nothing fails, because then passing tests would prove nothing.
 */
export function confirmRed(spec: FeatureSpec, report: TestReport, earlier: Record<string, string[]>) {
  const failed = new Set(report.failed.map(({ test }) => test));
  const testsByAc: Record<string, string[]> = {};
  for (const { id } of spec.acceptanceCriteria) {
    const known = new Set(earlier[id]);
    testsByAc[id] = (report.acCoverage[id] ?? []).filter((test) => !known.has(test));
  }

  const missing = Object.keys(testsByAc).filter((id) => testsByAc[id]!.length === 0);
  if (missing.length > 0) {
    // A file that fails to load runs none of its tests, so its error explains the gap.
    const reason = report.failed.find(({ test }) => !/\bAC-\d+\b/.test(test));
    throw new Error(`No new test ran for ${missing.join(', ')}.${reason ? ` ${reason.test}: ${reason.message.slice(0, 500)}` : ''}`);
  }
  const alreadyPassing = Object.keys(testsByAc).filter((id) => testsByAc[id]!.every((test) => !failed.has(test)));
  if (alreadyPassing.length === spec.acceptanceCriteria.length) {
    throw new Error('Every new test already passes, so the tests do not describe anything new.');
  }
  return { testsByAc, alreadyPassing };
}

export const confirmRedStep = createStep({
  id: 'confirm-red',
  description: 'Plain step: runs the new tests and confirms they fail before any code is written.',
  inputSchema: TestsHandoff,
  outputSchema: RedHandoff,
  execute: async ({ inputData }) => {
    const { report } = await runTests(inputData.app, inputData.branch.dir);
    const { testsByAc, alreadyPassing } = confirmRed(inputData.spec, report, inputData.earlierAcTests);
    return { ...inputData, testSuite: { ...inputData.testSuite, testsByAc }, red: report, alreadyPassing };
  },
});
