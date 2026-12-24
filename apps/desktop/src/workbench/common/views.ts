import type { ComponentType } from 'react';
import type { IObservable } from '../../base/common/observable';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';

/** 옆 칸에 넣는 화면 */
export interface ViewDescriptor {
  id: string;
  title: string;
  /** lucide 아이콘의 이름 */
  icon: string;
  location: 'left' | 'right';
  order: number;
  component: ComponentType;
  /** 아이콘에 겹쳐 보일 개수 */
  count?: (accessor: ServicesAccessor) => IObservable<number>;
}

/** 탭으로 여는 화면. 문서도 그중 하나다 */
export interface PanelDescriptor {
  type: string;
  title: string;
  icon?: 'file' | 'folder' | 'outline' | 'agent' | 'terminal' | 'settings' | 'inspect';
  singleton?: boolean;
  /** 받는 값은 탭을 열 때 넘긴 것. 껐다 켜도 남으므로 글과 숫자만 담는다 */
  component: ComponentType<{ tabId: string; params: Readonly<Record<string, unknown>> }>;
}

const views = new Map<string, ViewDescriptor>();
const panels = new Map<string, PanelDescriptor>();

export function registerView(view: ViewDescriptor): void {
  if (views.has(view.id)) throw new Error(`이미 있는 화면입니다: ${view.id}`);
  views.set(view.id, view);
}
export const getViews = (location: ViewDescriptor['location']): readonly ViewDescriptor[] => [...views.values()].filter((view) => view.location === location).sort((a, b) => a.order - b.order);

export function registerPanel(panel: PanelDescriptor): void {
  if (panels.has(panel.type)) throw new Error(`이미 있는 탭입니다: ${panel.type}`);
  panels.set(panel.type, panel);
}
export const getPanels = (): readonly PanelDescriptor[] => [...panels.values()];
