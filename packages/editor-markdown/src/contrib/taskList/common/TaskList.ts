import { TaskItem as TiptapTaskItem, TaskList } from '@tiptap/extension-list';

export { TaskList };

export const TaskItem = TiptapTaskItem.extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // 커서가 있는 할 일의 체크를 바꾼다
      'Mod-Enter': ({ editor }) => {
        const { $from } = editor.state.selection;
        let depth = $from.depth;
        while (depth > 0 && $from.node(depth).type !== this.type) depth -= 1;
        if (depth === 0) return false;
        const { checked } = $from.node(depth).attrs;
        return editor.commands.command(({ tr }) => Boolean(tr.setNodeAttribute($from.before(depth), 'checked', !checked)));
      },
    };
  },
}).configure({ nested: true });
