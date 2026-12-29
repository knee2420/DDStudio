import type { Feature } from '../../platform/entitlement/common/features';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';

/** 글을 보낼 자리 하나. 문서마다 하나씩 여러 개일 수 있다 */
export interface SendPlace {
  key: string;
  label: string;
  /** 오른쪽에 흐리게 */
  hint?: string;
  /** 보내고, 사람에게 알릴 말을 준다 */
  send(accessor: ServicesAccessor, text: string): Promise<string>;
}
/** AI의 답을 보낼 곳. 기능마다 하나씩 더한다. 보내는 쪽은 무엇이 있는지 모른다 */
export interface SendTarget {
  id: string;
  group: 'document' | 'other';
  order: number;
  icon: string;
  feature?: Feature;
  places(accessor: ServicesAccessor): readonly SendPlace[];
}
const targets: SendTarget[] = [];
export const registerSendTarget = (target: SendTarget): void => void targets.push(target);
export const getSendTargets = (): readonly SendTarget[] => targets.toSorted((a, b) => a.group.localeCompare(b.group) || a.order - b.order);
