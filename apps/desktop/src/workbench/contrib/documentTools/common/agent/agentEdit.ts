import { EditRequest, EditResult, ErrorShape, FindHit, RequestId, SnapshotInput, Uri, type Snapshot } from 'contracts';
import { z } from 'zod';
import { createServiceIdentifier } from '../../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../../platform/ipc/common/ipc';

/** 사본이 없는 문서가 화면에 열려 있으면 쓰던 글을 받는다 */
export const ReadLive = defineNotice('agent.edit.read', { requestId: RequestId, uri: Uri });
export const ApplyEdit = defineNotice('agent.edit.apply', {
  request: EditRequest,
  /** 보고 고친 글과, 할 일을 적용한 글. 화면은 이 차이를 지금 글에 얹는다 */
  base: z.string(),
  after: z.string(),
  /** 「고쳐도 됨」이면 묻지 않는다 */
  keep: z.boolean(),
  skipped: z.array(FindHit),
  /** 잰 것을 맡긴 도구에 잇는 이음표. 재지 않으면 없다 */
  carrier: z.record(z.string(), z.string()).optional(),
});
/** 부탁 번호로 답이 돌아온다. 화면은 본체가 시킨 일에 답을 잊지 않는다 */
export const AnswerEdit = defineRequest('agent.edit.answer', {
  requestId: RequestId,
  /** 지금의 글. 열려 있지 않으면 null */
  snapshot: SnapshotInput.nullable(),
  result: EditResult.nullable().default(null),
  error: ErrorShape.nullable().default(null),
});

export const IAgentEditHostService = createServiceIdentifier<IAgentEditHostService>('agentEditHostService');
export interface IAgentEditHostService {
  /** 화면에 맡기고 답을 기다린다. 새 글은 사본에 다시 담는다 */
  apply(edit: { request: Omit<EditRequest, 'requestId'>; base: string; after: string; keep: boolean; skipped: readonly FindHit[] }, signal: AbortSignal): Promise<{ result: EditResult; snapshot: Snapshot }>;
}
