import * as activity from './schema/activity';
import * as citation from './schema/citation';
import * as comment from './schema/comment';
import * as document from './schema/document';
import * as errors from './schema/errors';
import * as evaluation from './schema/evaluation';
import * as places from './schema/places';
import * as registry from './schema/registry';
import * as source from './schema/source';
import * as task from './schema/task';
import * as workspace from './schema/workspace';

export * from './schema/activity';
export * from './schema/comment';
export * from './schema/citation';
export * from './schema/document';
export * from './schema/errors';
export * from './schema/evaluation';
export * from './schema/ids';
export * from './schema/parse';
export * from './schema/places';
export * from './schema/registry';
export * from './schema/source';
export * from './schema/task';
export * from './schema/workspace';

/** 이름으로 찾는 dto 목록. 문서·도구가 쓴다. 파일에 더하면 저절로 들어온다. */
export const CONTRACTS = { ...places, ...task, ...activity, ...comment, ...citation, ...document, ...source, ...evaluation, ...errors, ...workspace, ...registry } as const;
export type ContractName = keyof typeof CONTRACTS;
