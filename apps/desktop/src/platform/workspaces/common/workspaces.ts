import { WorkspaceInfo } from 'contracts';
import type { FileSystemProvider } from 'filesystem';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

const Picked = {
  workspace: WorkspaceInfo.nullable(),
  /** 사람이 고른 때. 고르는 시간을 빼고 여는 시간만 재려고 쓴다 */
  pickedAt: z.number(),
};
/** 폴더를 고르기만 한다. 여는 것은 ReopenWorkspace. 그 사이에 화면이 쓰던 것을 마무리한다 */
export const PickWorkspace = defineRequest('workbench.workspace.pick', {}, Picked);
/** 어디에 둘지 사람이 고르고, 그 안에 빈 폴더를 만든다. 여는 것은 ReopenWorkspace */
export const CreateWorkspace = defineRequest('workbench.workspace.create', { name: z.string().min(1) }, Picked);
export const ReopenWorkspace = defineRequest('workbench.workspace.reopen', { id: z.string().min(1) }, { workspace: WorkspaceInfo });
/** 켤 때 : 지금 열린 폴더와 최근 폴더 */
export const GetWorkspace = defineRequest('workbench.workspace.get', {}, { workspace: WorkspaceInfo.nullable(), recent: z.array(WorkspaceInfo) });

/** 관리 화면에 보일 최근 폴더. location은 줄여 적은 위치다 */
export const WorkspaceEntry = WorkspaceInfo.extend({ location: z.string(), exists: z.boolean() });
export type WorkspaceEntry = z.infer<typeof WorkspaceEntry>;
export const ListWorkspaces = defineRequest('workbench.workspace.list', {}, { workspaces: z.array(WorkspaceEntry) });
/** 최근 목록에서만 뺀다. 폴더와 파일은 그대로 둔다. 열려 있는 것은 뺄 수 없다 */
export const ForgetWorkspace = defineRequest('workbench.workspace.forget', { id: z.string().min(1) });

/** 폴더 이름으로 쓸 수 없으면 그 까닭 */
export function workspaceNameProblem(name: string): string | null {
  if (name.trim() === '') return '이름을 적어 주세요';
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(name)) return '이름에 \\ / : * ? " < > | 는 쓸 수 없습니다';
  if (/[. ]$/.test(name)) return '이름은 점이나 빈칸으로 끝날 수 없습니다';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) return '윈도우가 쓰는 이름입니다';
  return null;
}

/** 본체가 아는 작업 폴더. 전체 경로는 화면에 넘기지 않는다 */
export interface HostWorkspace extends WorkspaceInfo {
  readonly rootPath: string;
  readonly files: FileSystemProvider;
}

export interface RecentWorkspace extends WorkspaceInfo {
  readonly rootPath: string;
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
  recent(): Promise<RecentWorkspace[]>;
  /** 최근 목록에서 빼고 색인을 지운다 */
  forget(id: string): Promise<void>;
}
