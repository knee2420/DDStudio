import type { WorkspaceInfo } from 'contracts';
import type { Event } from '../../../../base/common/event';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const OpenWorkspace = defineCommand<{ id: string | null }, { workspace: WorkspaceInfo | null }>('workspace.open');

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
  /** 앱을 켤 때 한 번 */
  restore(): Promise<void>;
  /** id가 null이면 고르는 창을 띄운다 */
  open(id: string | null): Promise<WorkspaceInfo | null>;
}
