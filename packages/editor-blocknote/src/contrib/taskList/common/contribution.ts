import { createCheckListItemBlockSpec } from '@blocknote/core';
import { itemBody } from '../../../common/basicBlocks';
import type { Contribution } from '../../../common/DocumentEditor';
import { taskListStorage } from './TaskList';

/** 할 일 */
export const taskList: Contribution = {
  name: 'taskList',
  blocks: { checkListItem: createCheckListItemBlockSpec() },
  storage: taskListStorage,
  storageRules: {
    read: { taskList: ({ content = [] }, to) => content.map((item) => ({ type: 'checkListItem', props: { checked: item.attrs?.checked ?? false }, ...to.body(item.content) })) },
    write: { checkListItem: (block, to) => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: block.props?.checked }, content: itemBody(block, to) }] }) },
  },
};
