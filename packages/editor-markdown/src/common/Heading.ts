import { InputRule } from '@tiptap/core';
import { Heading as TiptapHeading } from '@tiptap/extension-heading';
import { TextSelection } from '@tiptap/pm/state';
import { isListItem } from './blocks';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    splitHeading: {
      /** 제목에서 줄을 나눈다. 커서 뒤의 글은 일반 글이 되고, 빈 제목은 그 자리에서 일반 글이 된다 */
      splitHeading: () => ReturnType;
    };
  }
}

/** 제목 1~6 */
export const Heading = TiptapHeading.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      splitHeading:
        () =>
        ({ tr, commands }) => {
          const { selection } = tr;
          const { $from, empty } = selection;
          if (!(selection instanceof TextSelection) || $from.parent.type !== this.type) return false;
          if (empty && $from.parent.content.size === 0) return commands.setParagraph();
          if (!commands.splitBlock()) return false;
          // 맨 앞에서 나누면 위에 빈 줄이 생기고 제목은 그대로다
          const { parent } = tr.selection.$from;
          return (empty && $from.parentOffset === 0) || parent.type !== this.type || commands.setParagraph();
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitHeading(),
      // Tiptap은 같은 키를 다시 누르면 일반 글로 되돌린다. 여기서는 제목으로 남긴다
      ...Object.fromEntries(
        this.options.levels.map((level) => [`Mod-Alt-${level}`, () => this.editor.isActive('heading', { level }) || this.editor.commands.setHeading({ level })]),
      ),
    };
  },

  addInputRules() {
    return [
      ...this.parent!(),
      // 목록 항목의 첫 글은 제목이 될 수 없어서 목록에서 꺼내 바꾼다
      new InputRule({
        find: /^(#{1,6})\s$/,
        handler: ({ state, range, match, chain }) => {
          if (!isListItem(state.doc.resolve(range.from).node(-1))) return null;
          const level = this.options.levels.find((level) => level === match[1].length);
          if (level) chain().deleteRange(range).setHeading({ level }).run();
        },
      }),
    ];
  },

  // `# C #`의 마지막 #은 닫는 표기로 읽혀 사라진다
  renderMarkdown(node, helpers, context) {
    return this.parent!(node, helpers, context).replace(/(\s)(#+)$/, '$1\\$2');
  },
});
