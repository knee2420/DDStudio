import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';
import type { NewContextItem } from '../services/contextSources/common/contextSources';

/** 끌어 온 것 한 가지를 대화의 조각으로 바꾸는 법. 문서의 `registerDocumentDrop`과 짝이다 */
export interface ComposerDrop {
  type: string;
  /** 붙일 것이 없으면 빈 목록 */
  read(accessor: ServicesAccessor, data: string): readonly NewContextItem[];
}
const drops: ComposerDrop[] = [];
export const registerComposerDrop = (drop: ComposerDrop): void => void drops.push(drop);
export const findComposerDrop = ({ types }: DataTransfer): ComposerDrop | undefined => drops.find(({ type }) => types.includes(type));
