import { Pressable } from 'design-kit/core/inputs/pressable';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from '@tiptap/react';
import { Input } from 'design-kit/core/inputs/input';
import { Tabs as KitTabs } from 'design-kit/core/layout/tabs';
import { useState } from 'react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { Tabs, tabStart } from '../common/Tabs';
import './tabsView.css';

/** 열린 탭의 위치. 파일에는 남지 않는다 */
const openTabs = new PluginKey<number[]>('openTabs');

/** 커서가 든 탭을 연다 */
function tabAtCursor(state: EditorState): number | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.name === 'tab') return $from.before(depth);
  return null;
}

function openIndex(state: EditorState, tabsPos: number): number {
  const open = openTabs.getState(state) ?? [];
  let found = 0;
  state.doc.nodeAt(tabsPos)?.forEach((_tab, offset, index) => {
    if (open.includes(tabsPos + 1 + offset)) found = index;
  });
  return found;
}

function TabsView({ node, editor, getPos }: NodeViewProps) {
  const services = servicesOf(editor);
  const [renaming, setRenaming] = useState<number | null>(null);
  const position = () => getPos() ?? 0;
  const active = useEditorState({ editor, selector: ({ editor }) => openIndex(editor.state, position()) });

  const open = (index: number) => {
    const { tr, doc } = editor.state;
    editor.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(tabStart({ node, pos: position() }, index) + 1))));
  };

  return (
    <NodeViewWrapper className="dd-doc-tabs">
      {/* 열린 탭은 커서가 정한다. 그래서 누르면 커서를 옮긴다 */}
      <KitTabs value={active}>
        <KitTabs.List variant="plain" className="dd-controls dd-tabs-bar" contentEditable={false}>
          {Array.from({ length: node.childCount }, (_, index) => {
            const title = node.child(index).attrs.title as string;
            return renaming === index ? (
              <Input variant="plain"
                key={index}
                autoFocus
                defaultValue={title}
                aria-label={message(services, 'tabs.title')}
                onBlur={(event) => {
                  editor.commands.renameTab({ pos: position(), index, title: event.target.value.trim() });
                  setRenaming(null);
                }}
                onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              />
            ) : (
              <span key={index} className="dd-tabs-item">
                <KitTabs.Tab value={index} onClick={() => open(index)} onDoubleClick={() => editor.isEditable && setRenaming(index)}>
                  {title || message(services, 'tabs.untitled')}
                </KitTabs.Tab>
                {editor.isEditable && node.childCount > 1 && index === active && (
                  <Pressable aria-label={message(services, 'tabs.remove')} onClick={() => editor.commands.removeTab({ pos: position(), index })}>
                    ×
                  </Pressable>
                )}
              </span>
            );
          })}
          {editor.isEditable && (
            <Pressable aria-label={message(services, 'tabs.add')} onClick={() => editor.commands.addTab({ pos: position() })}>
              +
            </Pressable>
          )}
        </KitTabs.List>
      </KitTabs>
      <NodeViewContent />
    </NodeViewWrapper>
  );
}

export const TabsWithView = Tabs.extend({
  addNodeView: () => ReactNodeViewRenderer(TabsView),
  addProseMirrorPlugins: () => [
    new Plugin<number[]>({
      key: openTabs,
      state: {
        init: () => [],
        apply: (tr, open, _before, state) => {
          const moved = tr.docChanged ? open.map((pos) => tr.mapping.map(pos)) : open;
          const current = tabAtCursor(state);
          if (current === null || moved.includes(current)) return moved;
          // 같은 묶음에서 열려 있던 탭은 닫는다
          const group = state.doc.resolve(current).before();
          return [...moved.filter((pos) => state.doc.resolve(pos).depth === 0 || state.doc.resolve(pos).before() !== group), current];
        },
      },
      props: {
        decorations: (state) => {
          const decorations: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name === 'tabs') {
              const active = openIndex(state, pos);
              node.forEach((tab, offset, index) => {
                if (index === active) decorations.push(Decoration.node(pos + 1 + offset, pos + 1 + offset + tab.nodeSize, { class: 'dd-tab-open' }));
              });
            }
            return !node.isTextblock;
          });
          return DecorationSet.create(state.doc, decorations);
        },
      },
    }),
  ],
});
