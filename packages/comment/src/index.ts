export type { BaseComment, BaseThread, CommentExtra, Comments, CommentsOptions, Mention, Mentionable, NewAnswer, NewComment, ThreadExtra } from './contract/types';
export { CommentError, createComments, isWriting, sortThreads } from './core/comments';
export { completeMention, findMentions, matchMentions, mentionQuery } from './core/mentions';
