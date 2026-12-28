import { WorkspaceInfo } from 'contracts';
import type { FileSystemProvider } from 'filesystem';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

export const PickWorkspace = defineRequest('workbench.workspace.pick', {}, {
  workspace: WorkspaceInfo.nullable(),
  /** 사람이 고른 때. 고르는 시간을 빼고 여는 시간만 재려고 쓴다 */
  pickedAt: z.number(),
});
export const ReopenWorkspace = defineRequest('workbench.workspace.reopen', { id: z.string().min(1) }, { workspace: WorkspaceInfo });
/** 켤 때 : 지금 열린 폴더와 최근 폴더 */
export const GetWorkspace = defineRequest('workbench.workspace.get', {}, { workspace: WorkspaceInfo.nullable(), recent: z.array(WorkspaceInfo) });

/** 본체가 아는 작업 폴더. 전체 경로는 화면에 넘기지 않는다 */
export interface HostWorkspace extends WorkspaceInfo {
  readonly rootPath: string;
  readonly files: FileSystemProvider;
}

export const IWorkspaceHostService = createServiceIdentifier<IWorkspaceHostService>('workspaceHostService');
export interface IWorkspaceHostService {
  /** 다른 폴더로 바뀌었을 때. 닫혔으면 null */
  readonly onDidChange: Event<HostWorkspace | null>;
  readonly current: HostWorkspace | null;
  /** 열린 폴더. 없으면 `not_found` */
  require(): HostWorkspace;
  open(rootPath: string): Promise<HostWorkspace>;
  /** 최근에 연 폴더. 가장 최근 것이 앞 */
  recent(): Promise<{ id: string; name: string; rootPath: string }[]>;
}
