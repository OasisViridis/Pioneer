import { z } from 'zod';

import { EDIT_FILE_BYTES } from './agent-edit';
import { RunIdentitySchema } from './pioneer-run';
import { WriteTargetPathSchema } from './write-permission';

/**
 * Read-only review of the file result a run recorded (Issue #21). Main binds
 * the path and the recorded versions to its own run record or the session's
 * persisted run summary; the renderer never supplies a path. The current
 * observation is a bounded fresh read, so a later edit can never be presented
 * as the content the run verified.
 */

export const RESULT_REVIEW_RECORDED_STATES = [
  'pending',
  'applied',
  'not_applied',
  'unverified',
] as const;
export const ResultReviewRecordedStateSchema = z.enum(
  RESULT_REVIEW_RECORDED_STATES,
);

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const recordedBytesSchema = z.number().int().nonnegative().max(EDIT_FILE_BYTES);

export const ResultReviewRecordedSchema = z
  .object({
    state: ResultReviewRecordedStateSchema,
    code: z.string().max(64).nullable(),
    beforeBytes: recordedBytesSchema,
    afterBytes: recordedBytesSchema,
    beforeSha256: sha256Schema,
    afterSha256: sha256Schema,
    /** The after version is the earlier verified content, not this attempt. */
    preserved: z.boolean(),
  })
  .strict();

export const RESULT_REVIEW_CURRENT_STATUSES = [
  'available',
  'missing',
  'unsupported',
  'too_large',
  'unreadable',
] as const;
export const ResultReviewCurrentStatusSchema = z.enum(
  RESULT_REVIEW_CURRENT_STATUSES,
);

export const ResultReviewCurrentSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('available'),
      bytes: recordedBytesSchema,
      sha256: sha256Schema,
      text: z.string().max(EDIT_FILE_BYTES),
    })
    .strict(),
  z.object({ status: z.literal('missing') }).strict(),
  z.object({ status: z.literal('unsupported') }).strict(),
  z.object({ status: z.literal('too_large') }).strict(),
  z.object({ status: z.literal('unreadable') }).strict(),
]);

export const ResultReviewSchema = z
  .object({
    identity: RunIdentitySchema,
    path: WriteTargetPathSchema,
    /** Terminal summary time; null while the run is still retained live. */
    recordedAt: z.iso.datetime().nullable(),
    /** When main actually read the current target for this reply. */
    observedAt: z.iso.datetime(),
    recorded: ResultReviewRecordedSchema,
    current: ResultReviewCurrentSchema,
  })
  .strict();

export const RESULT_REVIEW_CODES = [
  'INVALID_REQUEST',
  'UNTRUSTED_SENDER',
  'BINDING_MISMATCH',
  'RESULT_NOT_FOUND',
  'PROJECT_UNAVAILABLE',
] as const;
export const ResultReviewCodeSchema = z.enum(RESULT_REVIEW_CODES);

export const ResultReviewReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), review: ResultReviewSchema }).strict(),
  z.object({ ok: z.literal(false), code: ResultReviewCodeSchema }).strict(),
]);

export const ResultRevealReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }).strict(),
  z.object({ ok: z.literal(false), code: ResultReviewCodeSchema }).strict(),
]);

export type ResultReviewRecorded = z.infer<typeof ResultReviewRecordedSchema>;
export type ResultReviewRecordedState = z.infer<
  typeof ResultReviewRecordedStateSchema
>;
export type ResultReviewCurrent = z.infer<typeof ResultReviewCurrentSchema>;
export type ResultReviewCurrentStatus = z.infer<
  typeof ResultReviewCurrentStatusSchema
>;
export type ResultReview = z.infer<typeof ResultReviewSchema>;
export type ResultReviewCode = z.infer<typeof ResultReviewCodeSchema>;
export type ResultReviewReply = z.infer<typeof ResultReviewReplySchema>;
export type ResultRevealReply = z.infer<typeof ResultRevealReplySchema>;

export const RESULT_REVIEW_VERDICTS = [
  'matches_applied',
  'applied_with_later_attempt',
  'changed_after_run',
  'unchanged_not_applied',
  'changed_since_attempt',
  'matches_unverified',
  'unchanged_unverified',
  'changed_unverified',
  'pending',
  'missing',
  'unsupported',
  'too_large',
  'unreadable',
] as const;
export type ResultReviewVerdict = (typeof RESULT_REVIEW_VERDICTS)[number];

/**
 * Compares the fresh observation with the recorded before/after versions. Only
 * an applied result whose current hash equals the verified after hash may be
 * presented as matching; every other combination stays a distinct state.
 */
export function resultReviewVerdict(review: ResultReview): ResultReviewVerdict {
  if (review.recorded.state === 'pending') return 'pending';
  switch (review.current.status) {
    case 'missing':
      return 'missing';
    case 'unsupported':
      return 'unsupported';
    case 'too_large':
      return 'too_large';
    case 'unreadable':
      return 'unreadable';
    case 'available': {
      const matchesAfter =
        review.current.sha256 === review.recorded.afterSha256;
      const matchesBefore =
        review.current.sha256 === review.recorded.beforeSha256;
      if (review.recorded.state === 'applied') {
        if (review.recorded.code !== null)
          // The verified before/after survives a later failed attempt; matching
          // it is not a clean success for the latest attempt.
          return matchesAfter
            ? 'applied_with_later_attempt'
            : 'changed_after_run';
        return matchesAfter ? 'matches_applied' : 'changed_after_run';
      }
      if (review.recorded.state === 'not_applied')
        return matchesBefore
          ? 'unchanged_not_applied'
          : 'changed_since_attempt';
      return matchesAfter
        ? 'matches_unverified'
        : matchesBefore
          ? 'unchanged_unverified'
          : 'changed_unverified';
    }
  }
}
