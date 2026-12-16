import { describe, expect, it } from 'vitest';
import { toTestReport } from '../src/mastra/checks/vitest-report';

describe('toTestReport', () => {
  it('counts passes, lists failures and maps tests to AC ids', () => {
    const report = toTestReport({
      testResults: [
        {
          name: '/app/tests/due-dates.test.tsx',
          status: 'failed',
          assertionResults: [
            { fullName: 'due dates AC-1 shows the date', status: 'passed', failureMessages: [] },
            { fullName: 'due dates AC-2 sorts by date', status: 'failed', failureMessages: ['expected 1 to be 2'] },
            { fullName: 'due dates AC-1 AC-2 keeps the order after a reload', status: 'passed', failureMessages: [] },
            { fullName: 'a skipped test', status: 'skipped', failureMessages: [] },
          ],
        },
      ],
    });

    expect(report.passed).toBe(2);
    expect(report.failed).toEqual([{ test: 'due dates AC-2 sorts by date', message: 'expected 1 to be 2' }]);
    expect(report.acCoverage).toEqual({
      'AC-1': ['due dates AC-1 shows the date', 'due dates AC-1 AC-2 keeps the order after a reload'],
      'AC-2': ['due dates AC-2 sorts by date', 'due dates AC-1 AC-2 keeps the order after a reload'],
    });
  });

  it('reports a test file that failed to load', () => {
    const report = toTestReport({
      testResults: [{ name: 'broken.test.ts', status: 'failed', message: 'SyntaxError', assertionResults: [] }],
    });
    expect(report.failed).toEqual([{ test: 'broken.test.ts', message: 'SyntaxError' }]);
  });
});
