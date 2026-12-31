import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { FeatureSpec } from '../schemas/handoffs';
import { SpecHandoff } from '../schemas/run';
import { writeSpec } from './product';

/**
 * Human checkpoint after the spec is written. The run suspends here and waits,
 * minutes or days, for run.resume({ step: 'spec-approval-gate', resumeData }).
 * Approve continues to the branch and the tests. Reject ends the run cleanly with bail().
 * Edit sends your notes to the product agent once and waits again with the new spec.
 */
export const SpecDecision = z
  .object({
    decision: z.enum(['approve', 'reject', 'edit']),
    notes: z.string().optional(),
  })
  .refine(({ decision, notes }) => decision !== 'edit' || notes?.trim(), {
    path: ['notes'],
    message: 'Say what to change',
  });

export const specApprovalGate = createStep({
  id: 'spec-approval-gate',
  description: 'Pauses until you approve, edit or reject the FeatureSpec.',
  inputSchema: SpecHandoff,
  outputSchema: SpecHandoff,
  suspendSchema: z.object({ reason: z.string(), spec: FeatureSpec }),
  resumeSchema: SpecDecision,
  execute: async ({ inputData, resumeData, suspendData, suspend, bail, mastra, abortSignal, tracingContext }) => {
    // After an edit, the newest spec is the one this step last suspended with.
    const spec = suspendData?.spec ?? inputData.spec;
    const reason = 'Review the spec. Resume with decision "approve", "reject", or "edit" with notes.';
    if (!resumeData) return await suspend({ reason, spec });
    const { decision, notes } = resumeData;
    if (decision === 'edit') {
      const change = { spec, notes: notes! };
      return await suspend({ reason, spec: await writeSpec(mastra, { ...inputData, change }, { abortSignal, tracingContext }) });
    }
    if (decision === 'reject') {
      return bail({ outcome: 'rejected', app: inputData.app, spec, notes: notes ?? 'Spec rejected at the approval gate.' });
    }
    return { ...inputData, spec };
  },
});
