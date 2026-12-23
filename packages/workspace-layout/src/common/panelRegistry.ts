export type PanelIconKey = 'file' | 'folder' | 'outline' | 'agent' | 'terminal' | 'settings' | 'inspect';

export interface PanelDefinition<Params extends Record<string, unknown> = Record<string, unknown>> {
  /** 고유 패널 컴포넌트 식별자 (Dockview component key) */
  panelType: string;
  /** 기본 탭 제목 */
  title: string;
  /** 아이콘 키 (브라우저 어댑터가 lucide 아이콘으로 매핑) */
  iconKey?: PanelIconKey;
  /** true면 작업 공간 전체에 1개만 유지하고 재오픈 시 기존 패널로 포커스 */
  singleton?: boolean;
  /** 최소 너비/높이 제약 */
  minWidth?: number;
  minHeight?: number;
  /** 별도 창(Popout) 분리 허용 여부 */
  allowPopout?: boolean;
  /** 기본 파라미터 팩토리 */
  defaultParams?: () => Params;
}

export interface PanelRegistry {
  register: (def: PanelDefinition) => void;
  get: (panelType: string) => PanelDefinition | undefined;
  has: (panelType: string) => boolean;
  list: () => PanelDefinition[];
}

export function createPanelRegistry(initial: PanelDefinition[] = []): PanelRegistry {
  const map = new Map<string, PanelDefinition>();
  for (const def of initial) {
    map.set(def.panelType, def);
  }
  return {
    register(def) {
      map.set(def.panelType, def);
    },
    get(panelType) {
      return map.get(panelType);
    },
    has(panelType) {
      return map.has(panelType);
    },
    list() {
      return Array.from(map.values());
    },
  };
}
