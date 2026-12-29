import { z } from 'zod';
import { defineRecords } from '../../../../platform/storage/common/records';

/** 답 하나에 매긴 것. 메시지마다 하나 */
export const ReplyRating = z.object({
  messageId: z.string().min(1),
  conversationId: z.string().min(1),
  value: z.enum(['good', 'bad']),
  updatedAt: z.number(),
});
export type ReplyRating = z.infer<typeof ReplyRating>;
export const RatingRecords = defineRecords('ratings', ReplyRating);
