import { describe, expect, it } from 'vitest';
import { FeatureSpec, TestSuite } from '../src/mastra/schemas/handoffs';

const validSpec = {
  slug: 'due-dates',
  title: 'Due dates on todos',
  problem: 'Users cannot see what is due soon.',
  userStories: ['As a user, I want to set a due date, so that I know what to do first.'],
  acceptanceCriteria: [
    { id: 'AC-1', given: 'a todo', when: 'I set a due date', then: 'the date shows next to it' },
    { id: 'AC-2', given: 'todos with due dates', when: 'I sort by due date', then: 'the earliest comes first' },
  ],
  outOfScope: ['Reminders'],
  risks: [],
};

describe('FeatureSpec', () => {
  it('accepts a well-formed spec', () => {
    expect(FeatureSpec.parse(validSpec)).toEqual(validSpec);
  });

  it('rejects malformed and duplicate acceptance criterion ids', () => {
    const badId = { ...validSpec, acceptanceCriteria: [{ ...validSpec.acceptanceCriteria[0], id: 'criterion-1' }] };
    expect(FeatureSpec.safeParse(badId).success).toBe(false);

    const duplicate = {
      ...validSpec,
      acceptanceCriteria: [validSpec.acceptanceCriteria[0], validSpec.acceptanceCriteria[0]],
    };
    const result = FeatureSpec.safeParse(duplicate);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('Duplicate acceptance criterion id AC-1');
  });

  it('rejects a slug that is not kebab-case', () => {
    expect(FeatureSpec.safeParse({ ...validSpec, slug: 'Due Dates' }).success).toBe(false);
  });
});

describe('TestSuite', () => {
  it('keys tests by AC id only', () => {
    expect(TestSuite.safeParse({ filesChanged: [], testsByAc: { 'AC-1': ['AC-1 shows the date'] } }).success).toBe(true);
    expect(TestSuite.safeParse({ filesChanged: [], testsByAc: { misc: ['a test'] } }).success).toBe(false);
  });
});
