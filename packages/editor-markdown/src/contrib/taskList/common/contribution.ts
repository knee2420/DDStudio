import type { Contribution } from '../../../common/contribution';
import { TaskItem, TaskList } from './TaskList';

/** 할 일 */
export const taskList: Contribution = {
  name: 'taskList',
  extensions: [TaskItem, TaskList],
  menuItems: [
    { id: 'taskList', group: 'list', label: 'block.taskList', icon: '☑', keywords: ['todo', 'task', 'check'], turnInto: true, run: (editor) => editor.commands.toggleTaskList() },
  ],
};
