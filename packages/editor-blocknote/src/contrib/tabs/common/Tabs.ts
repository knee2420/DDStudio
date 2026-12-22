import type { BlockConfig } from '@blocknote/core';
import { Extension, findParentNodeClosestToPos, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tabs: {
      /** 끝에 탭을 더하고 연다 */
      addTab: (options?: { pos?: number; title?: string }) => ReturnType;
      /** 탭을 지운다. 하나만 남았으면 지우지 않는다 */
      removeTab: (options?: TabTarget) => ReturnType;
      renameTab: (options: TabTarget & { title: string }) => ReturnType;
    };
  }
}

interface TabTarget {
  /** 탭 묶음의 위치. 없으면 커서가 든 묶음 */
  pos?: number;
  /** 몇 번째 탭인지. 없으면 커서가 든 탭 */
  index?: number;
}

/** 탭 묶음. 글을 다 지워도 탭은 남는다 */
export const tabsConfig = { type: 'tabs', propSchema: {}, content: 'none', layoutOnly: true, children: { allow: ['tab'], min: 1, dissolve: false } } as const satisfies BlockConfig;
/** 탭 하나 */
export const tabConfig = {
  type: 'tab',
  propSchema: { title: { default: '' } },
  content: 'none',
  layoutOnly: true,
  placeable: 'namedOnly',
  children: { allow: 'blocks' },
} as const satisfies BlockConfig;
export const tabRules = { meta: { isolating: true, draggable: false } };

export const newTab = (title: string) => ({ type: 'tab', props: { title }, children: [{ type: 'paragraph' }] });

export const TabCommands = Extension.create({
  name: 'tabCommands',
  addCommands: () => ({
    addTab: ({ pos, title } = {}) => ({ tr, state, dispatch }) => {
      const tabs = findTabs(tr, { pos });
      if (!tabs) return false;
      if (!dispatch) return true;
      const { node } = tabs;
      const at = tabs.pos + node.nodeSize - 1;
      const { tab, blockContainer, paragraph } = state.schema.nodes;
      tr.insert(at, tab.create({ title: title ?? String(node.childCount + 1) }, blockContainer.create(null, paragraph.create())));
      tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)));
      return true;
    },
    removeTab: (target = {}) => ({ tr, dispatch }) => {
      const tabs = findTabs(tr, target);
      if (!tabs?.node.maybeChild(tabs.index) || tabs.node.childCount === 1) return false;
      const from = tabStart(tabs, tabs.index);
      if (dispatch) tr.delete(from, from + tabs.node.child(tabs.index).nodeSize);
      return true;
    },
    renameTab: ({ title, ...target }) => ({ tr, dispatch }) => {
      const tabs = findTabs(tr, target);
      if (!tabs?.node.maybeChild(tabs.index)) return false;
      if (dispatch) tr.setNodeAttribute(tabStart(tabs, tabs.index), 'title', title);
      return true;
    },
  }),
});

function findTabs({ doc, selection }: Transaction, { pos, index }: TabTarget) {
  const isTabs = (node: ProseMirrorNode) => node.type.name === 'tabs';
  const tabs = pos === undefined ? findParentNodeClosestToPos(selection.$from, isTabs) : { node: doc.nodeAt(pos)!, pos, depth: null };
  if (!tabs?.node || !isTabs(tabs.node)) return null;
  return { node: tabs.node, pos: tabs.pos, index: index ?? (tabs.depth === null ? 0 : selection.$from.index(tabs.depth)) };
}

/** 묶음 안 index번째 탭의 위치 */
export function tabStart({ node, pos }: { node: ProseMirrorNode; pos: number }, index: number): number {
  let start = pos + 1;
  for (let i = 0; i < index; i += 1) start += node.child(i).nodeSize;
  return start;
}

export const StoredTab = Node.create({ name: 'tab', ...containerBlock('tab', ['title']) });
/** `:::tabs` 안에 `:::tab {title="이름"}`을 둔다 */
export const StoredTabs = Node.create({ name: 'tabs', ...containerBlock('tabs', [], [{ type: 'tab', content: [{ type: 'paragraph' }] }]) });
