import { createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { FeatureSpec } from '../schemas/handoffs';
import { SpecHandoff } from './stubs';

/**
 * Human checkpoint after the spec is written. The run suspends here and waits,
 * minutes or days, for run.resume({ step: 'spec-approval-gate', resumeData }).
 * Approve continues to the tests. Reject ends the run cleanly with bail().
 * The "edit with notes" option (rerun product once) arrives in M1 with the real product agent.
 */
export const SpecDecision = z.object({
  decision: z.enum(['approve', 'reject']),
  notes: z.string().optional(),
});

export const specApprovalGate = createStep({
  id: 'spec-approval-gate',
  description: 'Pauses until you approve or reject the FeatureSpec.',
  inputSchema: SpecHandoff,
  outputSchema: SpecHandoff,
  suspendSchema: z.object({ reason: z.string(), spec: FeatureSpec }),
  resumeSchema: SpecDecision,
  execute: async ({ inputData, resumeData, suspend, bail }) => {
    if (!resumeData) {
      return await suspend({
        reason: 'Review the spec. Resume with decision "approve" or "reject".',
        spec: inputData.spec,
      });
    }
    if (resumeData.decision === 'reject') {
      return bail({
        outcome: 'rejected',
        app: inputData.app,
        spec: inputData.spec,
        notes: resumeData.notes ?? 'Spec rejected at the approval gate.',
      });
    }
    return inputData;
  },
});
