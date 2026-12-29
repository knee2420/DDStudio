export type { AnswerResult, Comments, CommentsOptions, Mention, Mentionable, NewReply, NewThread } from './contract/types';
export { adoptedOf, CommentError, createComments, isWriting, sortThreads } from './core/comments';
export { completeMention, findMentions, matchMentions, mentionQuery } from './core/mentions';
