import type { z } from 'zod';
import type { AppChecks } from '../checks/checks';
import type { CodeHandoff } from '../schemas/run';

/** The pull request text. Results come from the checks, and only the summary and notes from the agents. */
export function pullRequestBody(run: z.infer<typeof CodeHandoff>, checks: AppChecks): string {
  const { spec, testSuite, codeChange, alreadyPassing } = run;
  const failed = new Set(checks.tests.report.failed.map(({ test }) => test));
  const mark = (ok: boolean) => (ok ? 'passed' : '**failed**');
  const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

  const criteria = spec.acceptanceCriteria.map((ac) => {
    const tests = testSuite.testsByAc[ac.id] ?? [];
    const result = checks.tests.report.passed > 0 && tests.every((test) => !failed.has(test)) ? 'tests pass' : '**tests fail**';
    const early = alreadyPassing.includes(ac.id) ? ' (they also passed before the change)' : '';
    return `**${ac.id}**: given ${ac.given}, when ${ac.when}, then ${ac.then}. ${result}${early}`;
  });

  return [
    `> Request: ${run.request.replace(/\s+/g, ' ')}`,
    checks.ok ? '' : '**The checks do not pass yet. This draft needs work before it can merge.**',
    `## What changed\n\n${codeChange.summary}\n\n${list([...testSuite.filesChanged, ...codeChange.filesChanged].map((file) => `\`${file}\``))}`,
    `## Acceptance criteria\n\n${list(criteria)}`,
    `## Checks\n\n${list([
      `Typecheck ${mark(checks.typecheck.ok)}`,
      `Lint ${mark(checks.lint.ok)}`,
      `Tests ${mark(checks.tests.ok)}: ${checks.tests.report.passed} passed, ${checks.tests.report.failed.length} failed`,
    ])}`,
    codeChange.notesForReviewer.length ? `## Notes for the reviewer\n\n${list(codeChange.notesForReviewer)}` : '',
    spec.outOfScope.length ? `## Out of scope\n\n${list(spec.outOfScope)}` : '',
    '---\n_Written by MiniFeatureFactory agents. A person has approved the spec, not the code._',
  ]
    .filter(Boolean)
    .join('\n\n');
}
