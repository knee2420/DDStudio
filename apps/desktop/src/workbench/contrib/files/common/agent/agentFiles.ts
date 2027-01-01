import { ErrorShape, RequestId, Uri } from 'contracts';
import { z } from 'zod';
import { createServiceIdentifier } from '../../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../../platform/ipc/common/ipc';

const FileChanges = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('move'), moves: z.array(z.object({ from: Uri, to: Uri })).min(1) }),
  z.object({ kind: z.literal('copy'), from: Uri, to: Uri }),
  z.object({ kind: z.literal('trash'), uris: z.array(Uri).min(1) }),
]);
export type FileChanges = z.output<typeof FileChanges>;

const FileChangeResult = z.object({
  /** 함께 고친 링크와 문서의 수 */
  links: z.number().default(0),
  documents: z.number().default(0),
  /** 링크를 고치지 못한 문서나, 휴지통으로 보내지 못한 파일 */
  failed: z.array(Uri).default([]),
});
export type FileChangeResult = z.output<typeof FileChangeResult>;

/** 에이전트가 파일을 옮기고, 복사하고, 버릴 때. 열린 탭, 승인 대기, 댓글, 버전이 따라가도록 사람과 같은 길로 한다 */
export const ChangeFiles = defineNotice('agent.files.change', { requestId: RequestId, change: FileChanges });
export const AnswerFiles = defineRequest('agent.files.answer', { requestId: RequestId, result: FileChangeResult.nullable().default(null), error: ErrorShape.nullable().default(null) });

export const IAgentFilesHostService = createServiceIdentifier<IAgentFilesHostService>('agentFilesHostService');
export interface IAgentFilesHostService {
  /** 화면에 맡기고 답을 기다린다 */
  change(change: FileChanges, signal: AbortSignal): Promise<FileChangeResult>;
}
