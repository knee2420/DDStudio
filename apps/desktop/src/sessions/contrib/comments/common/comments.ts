import { CommentThread, ThreadId, type Anchor, type CommentMaterial, type Uri } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

export const COMMENTS_VIEW = 'comments';

export const ListThreads = defineRequest('workbench.comments.list', {}, { threads: z.array(CommentThread) });
export const SaveThreads = defineRequest('workbench.comments.save', { threads: z.array(CommentThread).min(1) });
export const RemoveThreads = defineRequest('workbench.comments.remove', { threadIds: z.array(ThreadId).min(1) });

/** 고른 글에 댓글을 단다. 고른 글이 없으면 문서 전체에 */
export const AddComment = defineCommand<{ anchor: Anchor; quote: string } | void>('comments.add');
export const ShowComments = defineCommand<{ threadId: ThreadId } | void>('comments.show');
/** `@이어쓰기`: 적은 말과 붙인 자료로 그 자리에 회색 제안을 띄운다 */
export const ContinueHere = defineCommand<{ uri: Uri; anchor: Anchor | null; text: string; attached: readonly CommentMaterial[] }>('comments.continueHere');
