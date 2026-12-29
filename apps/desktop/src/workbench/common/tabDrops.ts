import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';

export interface TabDropPlace {
  groupId?: string;
  direction: 'within' | 'left' | 'right' | 'above' | 'below';
}
/** 탭 줄이나 칸 가장자리에 놓으면 여는 것. 기능마다 하나씩 더한다 */
export interface TabDrop {
  type: string;
  open(accessor: ServicesAccessor, data: string, to: TabDropPlace): void | Promise<void>;
}
const drops: TabDrop[] = [];
export const registerTabDrop = (drop: TabDrop): void => void drops.push(drop);
export const findTabDrop = ({ types }: { types: readonly string[] }): TabDrop | undefined => drops.find(({ type }) => types.includes(type));
