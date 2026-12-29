import { defineCommand } from '../../../../platform/commands/common/commands';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';

export interface WalkthroughStep {
  id: string;
  /** 짚을 것의 CSS 선택자. 비우면 가운데 */
  target?: string;
  title: string;
  body: string;
  /** 짚은 것을 눌러야 넘어간다 */
  advance?: 'next' | 'click';
  before?(accessor: ServicesAccessor): void | Promise<void>;
}
/** 안내 하나. 기능이 자기 것을 등록한다 */
export interface WalkthroughInfo {
  id: string;
  title: string;
  order: number;
  steps: readonly WalkthroughStep[];
}
const tours = new Map<string, WalkthroughInfo>();
export function registerWalkthrough(tour: WalkthroughInfo): void {
  if (tours.has(tour.id)) throw new Error(`이미 있는 안내입니다: ${tour.id}`);
  tours.set(tour.id, tour);
}
export const getWalkthroughs = (): readonly WalkthroughInfo[] => [...tours.values()].sort((a, b) => a.order - b.order);

export const StartWalkthrough = defineCommand<{ id: string } | void>('walkthrough.start');
