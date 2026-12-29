import type { Contribution } from '../../../common/DocumentEditor';
import { fold as extension } from './Fold';

/** 제목과 목록 접기 */
export const fold: Contribution = { name: 'fold', extensions: [extension()] };
