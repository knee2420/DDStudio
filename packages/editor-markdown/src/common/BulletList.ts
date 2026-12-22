import { InputRule } from '@tiptap/core';
import { BulletList as TiptapBulletList, ListItem as TiptapListItem } from '@tiptap/extension-list';
import type { Transaction } from '@tiptap/pm/state';
import { isListItem } from './blocks';
import { selectedBlocks } from './blockSelection';
import { itemToList, textToList, unwrapItem } from './editBlocks';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    setBulletList: {
      /** 고른 블록을 글머리 기호로 바꾼다. 번호나 할 일 목록에서는 고른 항목만 바뀐다 */
      setBulletList: () => ReturnType;
    };
    unwrapListItem: {
      /** 커서가 있는 목록 항목을 그 자리에서 일반 글로 바꾼다. 하위 항목은 목록으로 남는다 */
      unwrapListItem: () => ReturnType;
    };
  }
}

/** 글머리 기호 목록 */
export const BulletList = TiptapBulletList.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      setBulletList:
        () =>
        ({ tr, dispatch, commands }) => {
          const blocks = selectedBlocks(tr.selection);
          // 인용이나 콜아웃처럼 안에 글을 담은 블록은 Tiptap이 풀어서 바꾼다
          if (!blocks.every(({ node }) => isListItem(node) || ['paragraph', 'heading'].includes(node.type.name))) return commands.toggleBulletList();
          const others = blocks.filter(({ from }) => tr.doc.resolve(from).parent.type !== this.type);
          if (others.length === 0) return false;
          if (dispatch) {
            // 뒤에서부터 바꾸면 앞의 위치가 그대로다
            others.toReversed().forEach(({ node, from }) => (isListItem(node) ? itemToList : textToList)(tr, from, this.type));
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Tiptap은 다시 누르면 목록을 푼다. 여기서는 목록으로 남긴다
      'Mod-Shift-8': () => this.editor.commands.setBulletList() || true,
    };
  },

  addInputRules() {
    return [
      ...this.parent!(),
      // 이미 목록 항목이면 그 항목만 글머리 기호로 바꾼다
      new InputRule({
        find: /^\s?[-+*]\s$/,
        handler: ({ state, range, chain }) => {
          const $from = state.doc.resolve(range.from);
          if (!isListItem($from.node(-1)) || $from.index(-1) > 0) return null;
          chain().deleteRange(range).setBulletList().run();
        },
      }),
    ];
  },
});

const EMBEDS = ['youtube', 'video', 'audio', 'pdf', 'bookmark', 'embed', 'documentEmbed', 'syncedBlock'];

/** 커서가 첫 글에 있는 목록 항목의 자리 */
function itemAtCursor({ selection }: Transaction, name: string) {
  const { $from, empty } = selection;
  const depth = $from.depth - 1;
  if (!empty || depth < 1 || $from.node(depth).type.name !== name || $from.index(depth) > 0) return null;
  return { from: $from.before(depth), item: $from.node(depth), nested: isListItem($from.node(depth - 2)), atStart: $from.parentOffset === 0 };
}

/** 글머리 기호와 번호 목록이 함께 쓰는 항목 */
export const ListItem = TiptapListItem.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      unwrapListItem:
        () =>
        ({ tr, dispatch }) => {
          const at = itemAtCursor(tr, this.name);
          if (at && dispatch) unwrapItem(tr, at.from);
          return at !== null;
        },
    };
  },

  addKeyboardShortcuts() {
    const { editor, name } = this;
    return {
      ...this.parent?.(),
      Enter: () => {
        const at = itemAtCursor(editor.state.tr, name);
        // Tiptap은 하위 항목이 있는 빈 항목을 목록에서 꺼내지 않는다
        if (at && at.item.firstChild!.content.size === 0 && at.item.childCount > 1) {
          return at.nested ? editor.commands.liftListItem(name) : editor.commands.unwrapListItem();
        }
        return editor.commands.splitListItem(name);
      },
      Backspace: () => {
        const at = itemAtCursor(editor.state.tr, name);
        if (at) return at.atStart && editor.commands.first(({ commands }) => [() => commands.undoInputRule(), () => commands.unwrapListItem()]);
        // 항목 안에서 하위 목록 아래에 있는 글은 그 목록의 끝에 붙인다. Tiptap은 다시 항목으로 만든다
        const { $from, empty } = editor.state.selection;
        const inside = empty && $from.parentOffset === 0 && $from.depth > 1 && $from.node(-1).type.name === name;
        return inside && editor.commands.joinTextblockBackward();
      },
      'Shift-Tab': () => {
        const [first] = selectedBlocks(editor.state.selection);
        if (first?.node.type.name !== name) return false;
        // 맨 바깥 항목은 더 나갈 곳이 없다. Tiptap은 목록을 푼다
        return !isListItem(editor.state.doc.resolve(first.from).node(-1)) || editor.commands.liftListItem(name);
      },
    };
  },

  // 엔진은 항목이 글로 시작하지 않으면 빈 문단을 앞에 넣는다. `- :::pdf {…} :::`를 한 줄로 되돌려 쓴다
  renderMarkdown(node, helpers, context) {
    const [first, second] = node.content ?? [];
    const padded = first?.type === 'paragraph' && !first.content?.length && EMBEDS.includes(second?.type ?? '');
    return this.parent!(padded ? { ...node, content: node.content!.slice(1) } : node, helpers, context);
  },
});
