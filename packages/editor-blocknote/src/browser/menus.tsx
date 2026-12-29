import { filterSuggestionItems, SideMenuExtension } from '@blocknote/core/extensions';
import {
  BlockColorsItem,
  blockTypeSelectItems,
  DragHandleMenu,
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  EmojiPickerController,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  useComponentsContext,
  useDictionary,
  useEditorState,
  useExtensionState,
  usePortalElement,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { useCallback, useMemo } from 'react';
import type { DocumentEditor, MenuItem } from '../common/DocumentEditor';
import { duplicateBlock, selectBlockText } from '../common/blockActions';
import { message } from './messages';
import { afterSpace } from './SuggestionList';
import './menus.css';
import { viewContributionsOf, type EditorUiProps } from './viewContribution';

const Icon = ({ text }: { text: string }) => <span className="dd-menu-icon" aria-hidden>{text}</span>;

/** / 메뉴. BlockNote의 기본 항목에 우리 기능의 항목을 더한다 */
export function SlashMenu({ editor }: EditorUiProps) {
  const getItems = useCallback(async (query: string) => filterSuggestionItems(slashItems(editor), query), [editor]);
  return <SuggestionMenuController triggerCharacter="/" getItems={getItems} />;
}

function slashItems(editor: DocumentEditor): DefaultReactSuggestionItem[] {
  const { services } = editor;
  const items = [
    ...getDefaultReactSlashMenuItems(editor),
    ...editor.menuItems.map((item) => ({
      title: message(services, item.label),
      group: message(services, `group.${item.group}`),
      aliases: [message({ language: 'en' }, item.label), ...item.keywords],
      icon: <Icon text={item.icon} />,
      onItemClick: () => item.run(editor),
    })),
  ];
  // 이름이 같은 묶음은 한곳에 모은다
  const groups = [...new Set(items.map(({ group }) => group))];
  return groups.flatMap((group) => items.filter((item) => item.group === group));
}

/** 글자를 고르면 뜨는 메뉴. BlockNote의 기본 버튼에 우리 기능의 버튼을 더한다 */
export function SelectionMenu({ editor }: EditorUiProps) {
  const toolbar = useMemo(() => () => <Toolbar editor={editor} />, [editor]);
  return <FormattingToolbarController formattingToolbar={toolbar} />;
}

/** 파일을 올리고 내려받는 버튼. 북마크처럼 주소로 채우는 블록에서는 뺀다. 주소를 바꿀 때는 지우고 다시 넣는다 */
const UPLOAD_BUTTONS = ['replaceFileButton', 'fileDownloadButton'];

function Toolbar({ editor }: EditorUiProps) {
  const { Button } = useComponentsContext()!.FormattingToolbar;
  const { services, menuItems } = editor;
  const isAddress = useEditorState({ editor, selector: () => viewContributionsOf(editor).some(({ onAddress }) => onAddress?.[editor.getTextCursorPosition().block.type]) });
  const types = menuItems.filter((item): item is MenuItem & { turnInto: string } => item.turnInto !== undefined);
  return (
    <FormattingToolbar>
      {getFormattingToolbarItems([...blockTypeSelectItems(editor), ...types.map(({ label, turnInto, icon }) => ({ name: message(services, label), type: turnInto, icon: () => <Icon text={icon} /> }))]).filter(
        ({ key }) => !isAddress || !UPLOAD_BUTTONS.includes(key!),
      )}
      {menuItems
        .filter(({ onText }) => onText)
        .map((item) => (
          <Button key={item.id} className="bn-button" label={message(services, item.label)} mainTooltip={message(services, item.label)} icon={<Icon text={item.icon} />} onClick={() => item.run(editor)} />
        ))}
    </FormattingToolbar>
  );
}

/** 블록 왼쪽의 + ⋮⋮. BlockNote의 것 그대로이고, ⋮⋮ 메뉴의 끝에 우리 기능의 항목을 더한다 */
export function BlockSideMenu({ editor }: EditorUiProps) {
  const sideMenu = useMemo(() => {
    const menu = () => <BlockMenu editor={editor} />;
    return () => <SideMenu dragHandleMenu={menu} />;
  }, [editor]);
  return <SideMenuController sideMenu={sideMenu} />;
}

function BlockMenu({ editor }: EditorUiProps) {
  const { Item, Divider } = useComponentsContext()!.Generic.Menu;
  const { drag_handle } = useDictionary();
  const block = useExtensionState(SideMenuExtension, { editor, selector: (state) => state && editor.getBlock(state.blockId) });
  if (!block) return null;
  const actions = editor.services.blockActions?.() ?? [];
  return (
    <DragHandleMenu>
      <TurnInto editor={editor} blockId={block.id} />
      <Item className="bn-menu-item" onClick={() => duplicateBlock(editor, block.id)}>{message(editor.services, 'action.duplicate')}</Item>
      <RemoveBlockItem>{drag_handle.delete_menuitem}</RemoveBlockItem>
      <BlockColorsItem>{drag_handle.colors_menuitem}</BlockColorsItem>
      <TableRowHeaderItem>{drag_handle.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{drag_handle.header_column_menuitem}</TableColumnHeaderItem>
      {editor.menuItems
        .filter(({ onBlock }) => onBlock)
        .map((item) => (
          <Item
            key={item.id}
            className="bn-menu-item"
            onClick={() => {
              editor.setTextCursorPosition(block);
              item.run(editor);
            }}
          >
            {message(editor.services, item.label)}
          </Item>
        ))}
      {actions.length > 0 && <Divider className="bn-menu-divider" />}
      {actions.map(({ id, label, isBlocked, run }) => (
        <Item
          key={id}
          className="bn-menu-item"
          onClick={() => {
            if (!isBlocked) selectBlockText(editor, block.id);
            // 고른 글이 화면에 놓인 다음에 앱이 읽는다
            requestAnimationFrame(run);
          }}
        >
          {label}
        </Item>
      ))}
    </DragHandleMenu>
  );
}

/** 이 블록을 다른 종류로. 지금 종류에는 표시가 붙는다 */
function TurnInto({ editor, blockId }: EditorUiProps & { blockId: string }) {
  const { Root, Trigger, Dropdown, Item } = useComponentsContext()!.Generic.Menu;
  const portalElement = usePortalElement();
  const block = editor.getBlock(blockId);
  // 글이 든 블록만 바꿀 수 있다
  if (!block || !Array.isArray(block.content)) return null;
  const { props } = block as { props: Record<string, unknown> };
  const types = [
    ...blockTypeSelectItems(editor).map(({ name, type, props: next }) => ({ name, type, props: next as Record<string, unknown> | undefined })),
    ...editor.menuItems.flatMap(({ label, turnInto }) => (turnInto ? [{ name: message(editor.services, label), type: turnInto, props: undefined }] : [])),
  ];
  return (
    <Root position="right" sub portalElement={portalElement}>
      <Trigger sub><Item className="bn-menu-item" subTrigger>{message(editor.services, 'action.turnInto')}</Item></Trigger>
      <Dropdown sub className="bn-menu-dropdown">
        {types.map(({ name, type, props: next }) => (
          <Item
            key={`${type}:${JSON.stringify(next ?? {})}`}
            className="bn-menu-item"
            checked={type === block.type && Object.entries(next ?? {}).every(([key, value]) => props[key] === value)}
            onClick={() => editor.updateBlock(blockId, { type, props: next } as Parameters<typeof editor.updateBlock>[1])}
          >
            {name}
          </Item>
        ))}
      </Dropdown>
    </Root>
  );
}

/** `:`과 두 글자를 치면 뜨는 이모지. BlockNote의 것이고, `09:00`처럼 글자에 붙은 `:`에서는 열지 않는다 */
export const EmojiPicker = () => <EmojiPickerController triggerCharacter=":" shouldOpen={afterSpace} />;
