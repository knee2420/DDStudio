import type { ViewContribution } from '../../../browser/viewContribution';
import { blockHandle } from './BlockHandle';

/** 블록 손잡이. 넣은 문서 안에서는 바깥 손잡이와 겹치므로 달지 않는다 */
export const blockHandleView: ViewContribution = {
  name: 'blockHandle',
  extensions: ({ menuItems, nested }) => (nested ? [] : [blockHandle(menuItems)]),
};
