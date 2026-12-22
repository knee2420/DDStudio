import type { Contribution } from '../../../common/contribution';
import { FindReplace } from './FindReplace';

/** 찾기와 바꾸기 */
export const find: Contribution = {
  name: 'find',
  extensions: [FindReplace],
};
