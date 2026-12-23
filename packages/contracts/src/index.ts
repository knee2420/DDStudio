import { ApprovalDecision, ApprovalRequest, CommandInfo, Progress, TaskRequest } from './schema/agent';
import { Anchor } from './schema/anchor';
import { ErrorShape } from './schema/errors';
import { Annotation, Marker } from './schema/marks';

export * from './schema/agent';
export * from './schema/anchor';
export * from './schema/errors';
export * from './schema/marks';
export * from './schema/parse';
export * from './schema/ports';

/** 이름으로 찾는 계약 목록. 문서·도구가 쓴다. */
export const CONTRACTS = {
  ErrorShape,
  Anchor,
  Marker,
  Annotation,
  TaskRequest,
  Progress,
  ApprovalRequest,
  ApprovalDecision,
  CommandInfo,
} as const;
export type ContractName = keyof typeof CONTRACTS;
