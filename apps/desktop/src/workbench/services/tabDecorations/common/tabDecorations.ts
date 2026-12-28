import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 에디터 탭의 에이전트 상태: 보고 있음(context) · 지금 다루는 중(active) */
export type TabAgentPresence = 'context' | 'active';

const TAB_AGENT_RANK: Readonly<Record<TabAgentPresence, number>> = { context: 1, active: 2 };

/** 에디터 탭 바의 표시. 키는 tabId 또는 문서 uri */
export interface TabDecoration {
  agent?: TabAgentPresence;
  label?: string;
}
export type TabDecorations = ReadonlyMap<string, TabDecoration>;

const joinLabel = (top?: string, below?: string): string | undefined =>
  top && below ? `${top} · ${below}` : (top ?? below);

/** 두 탭 표시를 합친다. 상태 우선순위는 active > context */
export function mergeTabDecoration(below: TabDecoration, own: TabDecoration): TabDecoration {
  const next: TabDecoration = { ...below };
  if (own.agent !== undefined) {
    next.agent = below.agent === undefined || TAB_AGENT_RANK[own.agent] >= TAB_AGENT_RANK[below.agent] ? own.agent : below.agent;
  }
  const label = joinLabel(own.label, below.label);
  if (label !== undefined) next.label = label;
  return next;
}

/** 여러 기능이 낸 에디터 탭 표시를 모은다. 탭 바는 누가 냈는지 모른다 */
export const ITabDecorationsService = createServiceIdentifier<ITabDecorationsService>('tabDecorationsService');
export interface ITabDecorationsService {
  readonly decorations: IObservable<TabDecorations>;
  /** 한 탭에 여럿이면 order가 큰 것을 우선하되 상태 우선순위(active > context)를 지킨다 */
  addProvider(provider: IObservable<TabDecorations>, order: number): IDisposable;
}
