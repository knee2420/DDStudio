import { getNodeById } from '@blocknote/core';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { tiptapExtension } from '../../../common/tiptapExtension';

/** 묶음마다 열린 탭의 id. 파일에는 남지 않는다 */
const openTabs = new PluginKey<Record<string, string>>('openTabs');

/** 묶음에서 열린 탭의 id. 열어 둔 것이 없거나 지워졌으면 첫 탭 */
export function openTab(state: EditorState, tabsId: string): string | undefined {
  const tabs = getNodeById(tabsId, state.doc)?.node;
  const open = openTabs.getState(state)?.[tabsId];
  const ids = tabs?.children.map((tab) => tab.attrs.id as string) ?? [];
  return open && ids.includes(open) ? open : ids[0];
}

/** 커서가 들어간 탭을 연다 */
export const openTabsPlugin = tiptapExtension(
  Extension.create({
    name: 'openTabs',
    addProseMirrorPlugins: () => [
      new Plugin<Record<string, string>>({
        key: openTabs,
        state: {
          init: () => ({}),
          apply: (_tr, open, _before, { selection: { $from } }) => {
            let next: Record<string, string> | null = null;
            for (let depth = $from.depth; depth > 0; depth -= 1) {
              if ($from.node(depth).type.name !== 'tab') continue;
              const parentId = $from.node(depth - 1).attrs.id as string;
              const tabId = $from.node(depth).attrs.id as string;
              if ((next ?? open)[parentId] !== tabId) (next ??= { ...open })[parentId] = tabId;
            }
            return next ?? open;
          },
        },
      }),
    ],
  }),
);
