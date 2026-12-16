import { z } from 'zod';

/**
 * Typed handoffs between workflow steps. Each agent returns one of these through
 * structured output, so the next step gets checked data instead of free text.
 * M0 covers the MVP agents (product, testing, coder) and the test report.
 * Review, UxSpec and DocsUpdate arrive with their agents in M2 and M3.
 */

export const AcId = z.string().regex(/^AC-\d+$/, 'Acceptance criterion ids look like AC-1');
export type AcId = z.infer<typeof AcId>;

export const AcceptanceCriterion = z.object({
  id: AcId,
  given: z.string().min(1),
  when: z.string().min(1),
  then: z.string().min(1),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterion>;

/** Product agent output: what to build and how we'll know it works. */
export const FeatureSpec = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use a kebab-case slug, for example due-dates'),
    title: z.string().min(1),
    problem: z.string().min(1),
    userStories: z.array(z.string().min(1)).min(1),
    acceptanceCriteria: z.array(AcceptanceCriterion).min(1),
    outOfScope: z.array(z.string()),
    risks: z.array(z.string()),
  })
  .superRefine((spec, ctx) => {
    const seen = new Set<string>();
    for (const [index, criterion] of spec.acceptanceCriteria.entries()) {
      if (seen.has(criterion.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['acceptanceCriteria', index, 'id'],
          message: `Duplicate acceptance criterion id ${criterion.id}`,
        });
      }
      seen.add(criterion.id);
    }
  });
export type FeatureSpec = z.infer<typeof FeatureSpec>;

/** Testing agent output: the failing tests it wrote, grouped by the criterion each one checks. */
export const TestSuite = z.object({
  filesChanged: z.array(z.string()),
  testsByAc: z.record(AcId, z.array(z.string())),
});
export type TestSuite = z.infer<typeof TestSuite>;

/** Coder agent output: what it changed and what the reviewer should look at. */
export const CodeChange = z.object({
  filesChanged: z.array(z.string()),
  summary: z.string(),
  notesForReviewer: z.array(z.string()),
});
export type CodeChange = z.infer<typeof CodeChange>;

/** Plain step output: the Vitest run, with tests mapped to the AC ids in their names. */
export const TestReport = z.object({
  passed: z.number().int().nonnegative(),
  failed: z.array(z.object({ test: z.string(), message: z.string() })),
  acCoverage: z.record(AcId, z.array(z.string())),
});
export type TestReport = z.infer<typeof TestReport>;
