import type { WorkspaceInfo } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { WorkspaceEntry } from '../../../../platform/workspaces/common/workspaces';

export const OpenWorkspace = defineCommand<{ id: string | null }, { workspace: WorkspaceInfo | null }>('workspace.open');

/** 폴더를 보고, 만들고, 이름을 바꾸고, 옮기고, 목록에서 빼는 창. 맡는 것은 contrib/workspaces다 */
export const ManageWorkspaces = defineCommand('workspace.manage');

export interface WorkspaceState {
  /** 켜는 중이면 아직 모른다 */
  ready: boolean;
  current: WorkspaceInfo | null;
  recent: readonly WorkspaceInfo[];
}

export const IWorkspaceService = createServiceIdentifier<IWorkspaceService>('workspaceService');
export interface IWorkspaceService {
  readonly state: IObservable<WorkspaceState>;
  /** event.workspace.opened */
  readonly onDidOpen: Event<WorkspaceInfo>;
  /** 다른 폴더로 가는 중. 이때는 옛 폴더의 것을 저장하지 않는다 */
  readonly switching: boolean;
  /** 다른 폴더로 가기 전에 할 일. 쓰던 글을 저장하고 자리를 적어 둔다. 실패하면 가지 않는다 */
  onWillLeave(participant: () => Promise<void>): IDisposable;
  /** 지금 떠나면 사람이 알아야 할 것. 있으면 떠나기 전에 묻는다. 없으면 null */
  addLeaveWarning(warning: () => string | null): IDisposable;
  /** 앱을 켤 때 한 번 */
  restore(): Promise<void>;
  /** id가 null이면 고르는 창을 띄운다 */
  open(id: string | null): Promise<WorkspaceInfo | null>;
  /** 둘 곳을 고르면 빈 폴더를 만들어 연다. 그만두면 null */
  create(name: string): Promise<WorkspaceInfo | null>;
  list(): Promise<WorkspaceEntry[]>;
  /** 진짜 폴더의 이름이 바뀐다. 대화와 마킹은 이어진다. 그만두면 null */
  rename(id: string, name: string): Promise<WorkspaceInfo | null>;
  /** 옮길 곳을 고르는 창을 띄운다. 그만두면 null */
  move(id: string): Promise<WorkspaceInfo | null>;
  /** 밖에서 옮겨 잃어버린 폴더를 다시 고르는 창을 띄운다. 그만두면 null */
  relink(id: string): Promise<WorkspaceInfo | null>;
  /** 목록에서 빼고 색인을 지운다. 폴더와 대화는 그대로 둔다 */
  forget(id: string): Promise<void>;
}
