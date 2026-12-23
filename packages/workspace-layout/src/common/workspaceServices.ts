import type { TabMeta } from './tabModel';

export interface WorkspaceServices {
  /** 리소스(파일/문서 ID) 열기 요청 시 호스트가 처리하거나 기본 탭 파라미터 반환 */
  onOpenResource?: (resourceId: string) => void;
  /** 탭 닫기 직전 확인 (false 반환 시 닫기 취소 — 예: 저장되지 않은 문서 확인) */
  onBeforeClose?: (panelId: string, tab?: TabMeta) => boolean | Promise<boolean>;
  /** 활성 패널 변경 알림 */
  onActivePanelChange?: (panelId: string | undefined) => void;
  /** 레이아웃 스냅샷 변경 알림 (local-store 저장 연결용) */
  onLayoutChange?: (json: string) => void;
  /** Electron Popout 요청 시 호스트 제어 (미지정 시 Dockview 기본 window.open 동작) */
  popoutUrl?: string;
}
