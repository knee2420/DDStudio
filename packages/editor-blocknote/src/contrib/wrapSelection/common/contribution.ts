import type { Contribution } from '../../../common/DocumentEditor';
import { wrapSelection as extension } from './WrapSelection';

/** 고른 글을 괄호나 서식으로 감싸기 */
export const wrapSelection: Contribution = { name: 'wrapSelection', extensions: [extension()] };
