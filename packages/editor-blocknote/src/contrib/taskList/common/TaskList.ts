import { TaskItem, TaskList } from '@tiptap/extension-list';

/** `- [ ] 할 일` (Tiptap의 할 일 목록) */
export const taskListStorage = [TaskItem.configure({ nested: true }), TaskList];
