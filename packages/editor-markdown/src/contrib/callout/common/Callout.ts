import { mergeAttributes, Node, wrappingInputRule } from '@tiptap/core';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

/** 콜아웃 종류. 그 밖의 종류는 이름을 지키고 note 모양으로 보여 준다 */
export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: { setCallout: (type?: string) => ReturnType };
  }
}

/** 콜아웃. `:::callout {type="note" title="제목"}` … `:::` */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes: () => ({
    type: { default: 'note', parseHTML: (element) => element.dataset.callout ?? 'note', renderHTML: ({ type }) => ({ 'data-callout': type }) },
    title: { default: '', parseHTML: (element) => element.dataset.title ?? '', renderHTML: ({ title }) => (title ? { 'data-title': title } : {}) },
  }),
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ class: 'dd-callout' }, HTMLAttributes), 0],

  addCommands: () => ({
    setCallout: (type = 'note') => ({ commands }) => commands.wrapIn('callout', { type }),
  }),
  addInputRules() {
    return [
      wrappingInputRule({
        find: /^\[!(note|tip|important|warning|caution)\]\s$/i,
        type: this.type,
        getAttributes: ([, type]) => ({ type: type.toLowerCase() }),
      }),
    ];
  },
  addKeyboardShortcuts: () => ({
    // 빈 줄에서 Enter를 누르면 콜아웃 밖으로 나간다
    Enter: ({ editor }) => {
      const { $from, empty } = editor.state.selection;
      const inCallout = $from.depth > 1 && $from.node(-1).type.name === 'callout';
      const lastEmpty = inCallout && $from.parent.content.size === 0 && $from.indexAfter(-1) === $from.node(-1).childCount;
      return empty && lastEmpty && $from.node(-1).childCount > 1 && editor.commands.liftEmptyBlock();
    },
    Backspace: ({ editor }) => {
      const { $from, empty } = editor.state.selection;
      const atStart = empty && $from.parentOffset === 0 && $from.depth > 1 && $from.index(-1) === 0;
      return atStart && $from.node(-1).type.name === 'callout' && editor.commands.lift('callout');
    },
  }),

  ...containerBlock('callout', ['type', 'title']),
});
