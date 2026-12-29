import type { Contribution } from '../../../common/DocumentEditor';
import { notationDecorations } from './Notation';

/** 글자로 적힌 표기(수식, 다이어그램, 주석, 블록의 이름)를 보여 주는 법 */
export const notation: Contribution = {
  name: 'notation',
  extensions: [notationDecorations()],
};
