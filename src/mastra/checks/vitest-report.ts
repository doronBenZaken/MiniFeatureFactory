import { z } from 'zod';
import type { TestReport } from '../schemas/handoffs';

/** The parts of Vitest's JSON reporter output that the factory reads. */
const VitestJson = z.object({
  testResults: z.array(
    z.object({
      name: z.string(),
      message: z.string().optional(),
      status: z.string().optional(),
      assertionResults: z.array(
        z.object({
          fullName: z.string(),
          status: z.string(),
          failureMessages: z.array(z.string()).nullish(),
        }),
      ),
    }),
  ),
});

const AC_ID_PATTERN = /\bAC-\d+\b/g;

/**
 * Turns `vitest run --reporter=json` output into a TestReport.
 * Tests cite the criteria they check in their names, for example "AC-2 sorts by due date",
 * and acCoverage maps each AC id to those test names.
 */
export function toTestReport(raw: unknown): TestReport {
  const report = VitestJson.parse(raw);
  const failed: TestReport['failed'] = [];
  const acCoverage: Record<string, string[]> = {};
  let passed = 0;

  for (const file of report.testResults) {
    // A file that fails to load (for example a syntax error) has no assertion results.
    if (file.assertionResults.length === 0 && file.status === 'failed') {
      failed.push({ test: file.name, message: file.message ?? 'Test file failed to run' });
    }
    for (const test of file.assertionResults) {
      if (test.status === 'passed') passed += 1;
      else if (test.status === 'failed') {
        failed.push({ test: test.fullName, message: (test.failureMessages ?? []).join('\n').slice(0, 2_000) });
      }
      for (const acId of new Set(test.fullName.match(AC_ID_PATTERN) ?? [])) {
        (acCoverage[acId] ??= []).push(test.fullName);
      }
    }
  }

  return { passed, failed, acCoverage };
}
