import { getNodeById } from '@blocknote/core';
import { useEditorState } from '@blocknote/react';
import { TextSelection } from '@tiptap/pm/state';
import { useState } from 'react';
import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { message } from '../../../browser/messages';
import { tabConfig, tabRules, tabsConfig, tabStart } from '../common/Tabs';
import { openTab } from './openTabs';
import './tabsView.css';

function TabsView({ block, editor, slotRef }: BlockViewProps<typeof tabsConfig>) {
  const { services } = editor;
  const [renaming, setRenaming] = useState<number | null>(null);
  const find = () => {
    const found = getNodeById(block.id, editor.state.doc);
    return found && { node: found.node, pos: found.posBeforeNode };
  };
  const { titles, active } = useEditorState({
    editor,
    selector: () => {
      const tabs = find();
      return { titles: tabs ? tabs.node.children.map((tab) => tab.attrs.title as string) : [], active: tabs ? tabs.node.children.findIndex((tab) => tab.attrs.id === openTab(editor.state, block.id)) : 0 };
    },
  });

  const open = (index: number) => {
    const { tr, doc } = editor.state;
    editor.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(tabStart(find()!, index) + 1))));
  };
  const rename = (index: number, title: string) => {
    editor.commands.renameTab({ pos: find()?.pos, index, title });
    setRenaming(null);
  };

  return (
    <div className="dd-doc-tabs">
      <div className="dd-controls dd-tabs-bar" role="tablist" contentEditable={false}>
        {titles.map((title, index) =>
          renaming === index ? (
            <input key={index} autoFocus defaultValue={title} aria-label={message(services, 'tabs.title')} onBlur={(event) => rename(index, event.target.value.trim())} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
          ) : (
            <span key={index} className="dd-tabs-item">
              <button type="button" role="tab" aria-selected={index === active} onClick={() => open(index)} onDoubleClick={() => editor.isEditable && setRenaming(index)}>
                {title || message(services, 'tabs.untitled')}
              </button>
              {editor.isEditable && titles.length > 1 && index === active && (
                <button type="button" aria-label={message(services, 'tabs.remove')} onClick={() => editor.commands.removeTab({ pos: find()?.pos, index })}>
                  ×
                </button>
              )}
            </span>
          ),
        )}
        {editor.isEditable && (
          <button type="button" aria-label={message(services, 'tabs.add')} onClick={() => editor.commands.addTab({ pos: find()?.pos })}>
            +
          </button>
        )}
      </div>
      <div ref={slotRef} />
    </div>
  );
}

function TabView({ block, editor, slotRef }: BlockViewProps<typeof tabConfig>) {
  const open = useEditorState({
    editor,
    selector: () => {
      const tab = getNodeById(block.id, editor.state.doc);
      return tab !== undefined && openTab(editor.state, editor.state.doc.resolve(tab.posBeforeNode).parent.attrs.id) === block.id;
    },
  });
  return (
    <div className={open ? 'dd-tab dd-tab-open' : 'dd-tab'} role="tabpanel" aria-label={block.props.title}>
      <div ref={slotRef} />
    </div>
  );
}

/** 다른 프로그램에 붙이면 탭마다 이름과 내용이 이어진다 */
const TabsHtml = ({ childrenRef }: BlockViewProps<typeof tabsConfig>) => <div ref={childrenRef} />;
const TabHtml = ({ block, childrenRef }: BlockViewProps<typeof tabConfig>) => (
  <div>
    <p>
      <strong>{block.props.title}</strong>
    </p>
    <div ref={childrenRef} />
  </div>
);

export const tabsWithView = blockWithView(tabsConfig, { toExternalHTML: TabsHtml }, TabsView);
export const tabWithView = blockWithView(tabConfig, { ...tabRules, toExternalHTML: TabHtml }, TabView);
