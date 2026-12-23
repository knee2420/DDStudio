export type WorkspaceCommandId =
  | 'closeActiveTab'
  | 'reopenClosedTab'
  | 'splitRight'
  | 'splitDown'
  | 'togglePinActiveTab'
  | 'focusNextGroup'
  | 'toggleLeftSidebar'
  | 'toggleRightSidebar'
  | 'toggleBottomPanel'
  | 'floatActiveGroup'
  | 'popoutActiveGroup'
  | 'resetLayout';

export interface WorkspaceCommandSpec {
  id: WorkspaceCommandId;
  title: string;
  shortcut?: string;
  tinykeys?: string;
  description: string;
}

export const WORKSPACE_COMMANDS: readonly WorkspaceCommandSpec[] = [
  { id: 'closeActiveTab', title: '활성 탭 닫기', shortcut: 'Ctrl+W', tinykeys: '$mod+KeyW', description: '현재 포커스된 탭 닫기' },
  { id: 'reopenClosedTab', title: '방금 닫은 탭 다시 열기', shortcut: 'Ctrl+Shift+T', tinykeys: '$mod+Shift+KeyT', description: '최근 닫은 탭 스택에서 복원' },
  { id: 'splitRight', title: '오른쪽으로 분할', shortcut: 'Ctrl+\\', tinykeys: '$mod+Backslash', description: '활성 패널을 오른쪽 그룹으로 분할 복제/배치' },
  { id: 'splitDown', title: '아래로 분할', shortcut: 'Ctrl+Shift+\\', tinykeys: '$mod+Shift+Backslash', description: '활성 패널을 아래 그룹으로 분할 배치' },
  { id: 'togglePinActiveTab', title: '활성 탭 고정 전환', shortcut: 'Ctrl+Shift+Enter', description: '탭 고정(Pin) 상태 전환' },
  { id: 'focusNextGroup', title: '다음 그룹으로 포커스 이동', shortcut: 'F6', tinykeys: 'F6', description: '열려 있는 다음 패널 그룹에 포커스' },
  { id: 'toggleLeftSidebar', title: '좌측 사이드바 전환', shortcut: 'Ctrl+B', tinykeys: '$mod+KeyB', description: '좌측 탐색 사이드바 접기/펼치기' },
  { id: 'toggleRightSidebar', title: '우측 보조 패널 전환', shortcut: 'Ctrl+Alt+B', tinykeys: '$mod+Alt+KeyB', description: '우측 에이전트/인스펙터 사이드바 전환' },
  { id: 'toggleBottomPanel', title: '하단 패널 전환', shortcut: 'Ctrl+J', tinykeys: '$mod+KeyJ', description: '하단 로그/JSON 상태 패널 접기/펼치기' },
  { id: 'floatActiveGroup', title: '활성 그룹 플로팅 분리', description: '현재 그룹을 화면 위 떠 있는 창으로 분리' },
  { id: 'popoutActiveGroup', title: '새 창(Popout)으로 분리', description: '현재 그룹을 별도 브라우저/Electron 창으로 분리' },
  { id: 'resetLayout', title: '기본 레이아웃 초기화', description: '프리셋 기본 레이아웃으로 되돌리기' },
];

export interface WorkspaceCommandContext {
  hasActiveTab: boolean;
  canReopenClosedTab: boolean;
  groupCount: number;
}

export function canExecuteWorkspaceCommand(id: WorkspaceCommandId, ctx: WorkspaceCommandContext): boolean {
  switch (id) {
    case 'closeActiveTab':
    case 'splitRight':
    case 'splitDown':
    case 'togglePinActiveTab':
    case 'floatActiveGroup':
    case 'popoutActiveGroup':
      return ctx.hasActiveTab;
    case 'reopenClosedTab':
      return ctx.canReopenClosedTab;
    case 'focusNextGroup':
      return ctx.groupCount > 1;
    case 'toggleLeftSidebar':
    case 'toggleRightSidebar':
    case 'toggleBottomPanel':
    case 'resetLayout':
      return true;
  }
}

export type WorkspaceCommandHandlers = Partial<Record<WorkspaceCommandId, () => void>>;

export function dispatchWorkspaceCommand(
  id: WorkspaceCommandId,
  ctx: WorkspaceCommandContext,
  handlers?: WorkspaceCommandHandlers,
): boolean {
  if (!canExecuteWorkspaceCommand(id, ctx)) return false;
  handlers?.[id]?.();
  return true;
}
