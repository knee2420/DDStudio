import { filterSuggestionItems, SideMenuExtension } from '@blocknote/core/extensions';
import {
  AddBlockButton,
  BlockColorsItem,
  blockTypeSelectItems,
  DesktopFormattingToolbarController,
  DragHandleMenu,
  FormattingToolbar,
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
  useExtension,
  useExtensionState,
  usePortalElement,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type PointerEvent } from 'react';
import type { DocumentEditor, MenuItem } from '../common/DocumentEditor';
import { duplicateBlocks, selectBlockText } from '../common/blockActions';
import { isFrameType } from '../common/blocks';
import { clearSelectedBlockIds, isSelected, menuTargets, setSelectedBlockIds, useBlockMenuHighlight, useSelectedBlockIds } from './blockMenuState';
import { startBlockDrag } from './blockDrag/blockDrag';
import { message } from './messages';
import { afterSpace } from './SuggestionList';
import './menus.css';
import { viewContributionsOf, type EditorUiProps } from './viewContribution';

const HighlighterIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m9 11-6 6v3h9l3-3" />
    <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
  </svg>
);

const Icon = ({ text }: { text: string }) => (text === 'highlighter' ? <HighlighterIcon /> : <span className="dd-menu-icon" aria-hidden>{text}</span>);

const DragGripIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
    <circle cx="5.5" cy="3.5" r="1.2" />
    <circle cx="10.5" cy="3.5" r="1.2" />
    <circle cx="5.5" cy="8" r="1.2" />
    <circle cx="10.5" cy="8" r="1.2" />
    <circle cx="5.5" cy="12.5" r="1.2" />
    <circle cx="10.5" cy="12.5" r="1.2" />
  </svg>
);

/** / 메뉴. BlockNote의 기본 항목에 우리 기능의 항목을 더한다 */
export function SlashMenu({ editor }: EditorUiProps) {
  const getItems = useCallback(async (query: string) => filterSuggestionItems(slashItems(editor), query), [editor]);
  return <SuggestionMenuController triggerCharacter="/" getItems={getItems} />;
}

const shownItems = (editor: DocumentEditor): MenuItem[] => editor.menuItems.filter(({ isShown }) => isShown?.(editor) ?? true);

function slashItems(editor: DocumentEditor): DefaultReactSuggestionItem[] {
  const { services } = editor;
  const items = [
    ...getDefaultReactSlashMenuItems(editor),
    ...shownItems(editor).filter(({ isInSlashMenu }) => !isInSlashMenu).map((item) => ({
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

/**
 * 글자를 고르면 뜨는 메뉴. BlockNote의 기본 버튼에 우리 기능의 버튼을 더한다.
 * FormattingToolbarController는 휴대폰의 화면 키보드를 살피느라 `<html>`의 스타일을 고치고 읽기를 되풀이해,
 * 긴 글을 열 때마다 글 전체의 모양을 여러 번 다시 셈한다. 그래서 데스크톱의 것을 바로 쓴다
 */
export function SelectionMenu({ editor }: EditorUiProps) {
  const toolbar = useMemo(() => () => <Toolbar editor={editor} />, [editor]);
  return <DesktopFormattingToolbarController formattingToolbar={toolbar} />;
}

/** 파일을 올리고 내려받는 버튼. 북마크처럼 주소로 채우는 블록에서는 뺀다. 주소를 바꿀 때는 지우고 다시 넣는다 */
const UPLOAD_BUTTONS = ['replaceFileButton', 'fileDownloadButton'];
/** PDF 마크다운 표기(`:::pdf {src width height page} :::`)에 남지 않는 파일 버튼 */
const PDF_HIDDEN_BUTTONS = ['fileCaptionButton', 'fileRenameButton'];

function Toolbar({ editor }: EditorUiProps) {
  const { Button } = useComponentsContext()!.FormattingToolbar;
  const { services, menuItems } = editor;
  const blockType = useEditorState({ editor, selector: () => editor.getTextCursorPosition().block.type });
  const isAddress = useEditorState({ editor, selector: () => viewContributionsOf(editor).some(({ onAddress }) => onAddress?.[editor.getTextCursorPosition().block.type]) });
  const hasInlineSelection = useEditorState({
    editor,
    selector: () => {
      const block = editor.getTextCursorPosition().block;
      return !editor.state.selection.empty && editor.schema.blockSchema[block.type]?.content !== 'none';
    },
  });
  const isPdf = blockType === 'pdf';
  const types = menuItems.filter((item): item is MenuItem & { turnInto: string } => typeof item.turnInto === 'string');
  return (
    <FormattingToolbar>
      {getFormattingToolbarItems([...blockTypeSelectItems(editor), ...types.map(({ label, turnInto, icon }) => ({ name: message(services, label), type: turnInto, icon: () => <Icon text={icon} /> }))]).filter(
        ({ key }) => (!isAddress || !UPLOAD_BUTTONS.includes(key!)) && (!isPdf || !PDF_HIDDEN_BUTTONS.includes(key!)),
      )}
      {hasInlineSelection &&
        menuItems
          .filter(({ onText }) => onText)
          .map((item) => (
            <Button key={item.id} className="bn-button" label={message(services, item.label)} mainTooltip={message(services, item.label)} icon={<Icon text={item.icon} />} onClick={() => item.run(editor)} />
          ))}
    </FormattingToolbar>
  );
}

const HEADING_SCALE: Record<number, number> = { 1: 3, 2: 2, 3: 1.3, 4: 1, 5: 0.9, 6: 0.8 };
const HEADING_INLINE = ':scope > .bn-block > .bn-block-content[data-content-type="heading"] > .bn-inline-content, :scope > .bn-block > .bn-toggle-frame > .bn-toggle-slot > .bn-block-content[data-content-type="heading"] > .bn-inline-content';

/** BlockNote의 SideMenuController는 제목 1~3만 세로 오프셋을 두고 4~6은 0으로 두어 18px 상단 여백 위에 뜬다. 모든 제목의 첫 줄 중앙에 맞춘다 */
function sideMenuCrossOffset(editor: DocumentEditor, blockId: string | undefined, menuHeight: number, reference?: Element): number {
  const block = blockId ? editor.getBlock(blockId) : undefined;
  if (!block) return 0;
  if (block.type === 'heading') {
    const blockEl = reference ?? editor.domElement?.querySelector<HTMLElement>(`[data-id="${CSS.escape(block.id)}"]`);
    const inlineEl = blockEl?.querySelector<HTMLElement>(HEADING_INLINE);
    if (blockEl && inlineEl) {
      const inlineRect = inlineEl.getBoundingClientRect();
      const rawLineHeight = Number.parseFloat(getComputedStyle(inlineEl).lineHeight);
      const lineHeight = Number.isFinite(rawLineHeight) ? rawLineHeight : inlineRect.height;
      if (inlineRect.height > 0 || lineHeight > 0) return inlineRect.top - blockEl.getBoundingClientRect().top + lineHeight / 2 - menuHeight / 2;
    }
    const scale = HEADING_SCALE[Number(block.props.level)] ?? 1;
    return 18 + (16 * scale * 1.5 - menuHeight) / 2;
  }
  const props = block.props as Record<string, unknown>;
  if (editor.schema.blockSpecs[block.type]?.implementation.meta?.fileBlockAccept && !props.url) return 12;
  if (block.type === 'file') return 4;
  if (block.type === 'audio' || block.type === 'table') return 15;
  return 0;
}

/** 블록 왼쪽의 + ⋮⋮. 메뉴를 열면 대상 블록 행 전체를 강조하고, 메뉴는 핸들 왼쪽(본문 밖)으로 연다 */
export function BlockSideMenu({ editor }: EditorUiProps) {
  const sideMenuExt = useExtension(SideMenuExtension);
  const blockKey = useEditorState({
    editor,
    selector: () => {
      const id = sideMenuExt.store.state?.blockId;
      const block = id ? editor.getBlock(id) : undefined;
      return block ? `${block.id}:${block.type}:${String((block.props as Record<string, unknown>).level ?? '')}` : '';
    },
  });
  const sideMenu = useMemo(() => () => <CustomSideMenu editor={editor} />, [editor]);
  const floatingUIOptions = useMemo<ComponentProps<typeof SideMenuController>['floatingUIOptions']>(
    () => ({
      useFloatingOptions: {
        middleware: [
          {
            name: 'ddSideMenuOffset',
            fn({ y, rects, elements }) {
              const reference = 'contextElement' in elements.reference ? elements.reference.contextElement : elements.reference instanceof Element ? elements.reference : undefined;
              return { y: y + sideMenuCrossOffset(editor, sideMenuExt.store.state?.blockId, rects.floating.height || 26, reference) };
            },
          },
        ],
      },
    }),
    [editor, sideMenuExt, blockKey],
  );
  return <SideMenuController sideMenu={sideMenu} floatingUIOptions={floatingUIOptions} />;
}

function CustomSideMenu({ editor }: EditorUiProps) {
  const Components = useComponentsContext()!;
  const portalElement = usePortalElement();
  const dict = useDictionary();
  const sideMenu = useExtension(SideMenuExtension);
  const isEditable = useEditorState({ editor, selector: ({ editor: instance }) => instance.isEditable });
  const blockId = useExtensionState(SideMenuExtension, { editor, selector: (state) => state?.blockId });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  const isRtl = editor.domElement?.closest('[dir]')?.getAttribute('dir') === 'rtl';

  // 골라 둔 것에 할 메뉴면 고른 것이 이미 강조되어 있다
  const selectedIds = useSelectedBlockIds(editor);
  const isForBlock = menuOpen && blockId !== undefined && !isSelected(editor, blockId, selectedIds);
  useBlockMenuHighlight(editor, isForBlock ? blockId : null);

  useEffect(() => {
    if ((!isEditable || blockId === undefined) && menuOpenRef.current) {
      menuOpenRef.current = false;
      setMenuOpen(false);
      sideMenu.unfreezeMenu();
    }
  }, [isEditable, blockId, sideMenu]);

  useEffect(() => {
    return () => {
      if (menuOpenRef.current) {
        menuOpenRef.current = false;
        sideMenu.unfreezeMenu({ restoreFocus: false });
      }
    };
  }, [sideMenu]);

  if (!isEditable || blockId === undefined) return null;

  // 끌기가 시작되기 전에 마우스가 다른 줄로 넘어가면 손잡이도 그 줄로 옮겨 가, 끌기가 끊기거나 엉뚱한 블록이 잡힌다.
  // 누르는 순간 묶어 두고, 끌기가 끝나거나 메뉴가 닫히면 푼다
  const hold = ({ button, target }: PointerEvent) => {
    if (button !== 0 || !(target as Element).closest('.dd-drag-handle')) return;
    sideMenu.freezeMenu();
    // 손잡이 밖에서 떼면 메뉴도 끌기도 없다. 끌기가 시작되면 pointercancel이 오고, 그때는 끌기가 끝날 때 푼다
    const released = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest('.dd-drag-handle'))) sideMenu.unfreezeMenu({ restoreFocus: false });
    };
    window.addEventListener('pointerup', released, { once: true });
    window.addEventListener('pointercancel', () => window.removeEventListener('pointerup', released), { once: true });
  };
  const isInColumn = isInside(editor, blockId, 'column');

  return (
    <div className="dd-side-menu" data-menu-open={menuOpen ? 'true' : undefined} data-narrow={isInColumn || undefined} onPointerDownCapture={hold}>
      <SideMenu>
        {!isInColumn && <AddBlockButton />}
        <Components.Generic.Menu.Root
          onOpenChange={(open: boolean) => {
            menuOpenRef.current = open;
            setMenuOpen(open);
            if (open) sideMenu.freezeMenu();
            else sideMenu.unfreezeMenu();
          }}
          position={isRtl ? 'right-start' : 'left-start'}
          portalElement={portalElement}
        >
          <Components.Generic.Menu.Trigger>
            <Components.SideMenu.Button
              label={dict.side_menu.drag_handle_label}
              draggable={true}
              onDragStart={(event) => startBlockDrag(editor, event, blockId, () => sideMenu.unfreezeMenu({ restoreFocus: false }))}
              onDragEnd={() => sideMenu.unfreezeMenu({ restoreFocus: false })}
              className="bn-side-menu-button dd-drag-handle"
              icon={<DragGripIcon />}
            />
          </Components.Generic.Menu.Trigger>
          <BlockMenu editor={editor} />
        </Components.Generic.Menu.Root>
      </SideMenu>
    </div>
  );
}

const isInside = (editor: DocumentEditor, blockId: string, type: string): boolean => {
  const parent = editor.getParentBlock(blockId);
  return parent !== undefined && (parent.type === type || isInside(editor, parent.id, type));
};

/** 찾는 칸에서 화살표로 항목에 내려가고, Enter로 맨 위 항목을 고른다. 나머지 키는 메뉴가 가로채지 않게 한다 */
function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Escape') return;
  event.stopPropagation();
  if (event.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  const items = [...event.currentTarget.closest('.bn-menu-dropdown')!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
  if (event.key !== 'Enter') items.at(event.key === 'ArrowDown' ? 0 : -1)?.focus();
  else if (event.currentTarget.value.trim()) items[0]?.click();
}

/** 메뉴 위의 찾는 칸. 메뉴가 열릴 때마다 새로 놓인다 */
function MenuSearch({ label, query, onQuery }: { label: string; query: string; onQuery: (query: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    onQuery('');
    // 메뉴(Mantine)는 열리면서 자기의 빈 상자(data-autofocus)에 초점을 둔다. 그 초점을 찾는 칸이 받는다
    const menu = input.current?.closest('.bn-menu-dropdown');
    const take = ({ target }: Event) => {
      if ((target as Element).matches('[data-autofocus]')) input.current?.focus({ preventScroll: true });
    };
    menu?.addEventListener('focusin', take);
    return () => menu?.removeEventListener('focusin', take);
  }, [onQuery]);
  return (
    <div className="dd-menu-search-wrap" onClick={(event) => event.stopPropagation()}>
      <Input variant="plain" ref={input} type="search" className="dd-menu-search" value={query} placeholder={label} aria-label={label} onChange={(event) => onQuery(event.target.value)} onKeyDown={onSearchKeyDown} />
    </div>
  );
}

const matchesQuery = (query: string, ...fields: readonly string[]): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((field) => field.toLowerCase().includes(q));
};

function BlockMenu({ editor }: EditorUiProps) {
  const { Item, Divider } = useComponentsContext()!.Generic.Menu;
  const { drag_handle } = useDictionary();
  const block = useExtensionState(SideMenuExtension, { editor, selector: (state) => state && editor.getBlock(state.blockId) });
  const selectedIds = useSelectedBlockIds(editor);
  const [query, setQuery] = useState('');
  if (!block) return null;

  const targetIds = menuTargets(editor, block.id, selectedIds);
  // 여러 블록이나 틀을 골랐으면 모두에 할 수 있는 일만 보인다
  const isMulti = targetIds.length > 1 || targetIds[0] !== block.id;

  const turnIntoLabel = message(editor.services, 'action.turnInto');
  const duplicateLabel = message(editor.services, 'action.duplicate');
  const searchLabel = message(editor.services, 'handle.searchActions');
  const actions = editor.services.blockActions?.(isMulti) ?? [];
  const blockMenuItems = editor.menuItems.filter(({ onBlock }) => onBlock);

  const showTurnInto = !isMulti && !isFrameType(block.type) && matchesQuery(query, turnIntoLabel, message(editor.services, 'handle.turnInto'), 'turn into');
  const showDuplicate = matchesQuery(query, duplicateLabel, 'duplicate');
  const showDelete = matchesQuery(query, drag_handle.delete_menuitem, 'delete');
  const showColors = !isMulti && matchesQuery(query, drag_handle.colors_menuitem, 'color');
  const showRowHeader = !isMulti && block.type === 'table' && matchesQuery(query, drag_handle.header_row_menuitem, 'header row');
  const showColHeader = !isMulti && block.type === 'table' && matchesQuery(query, drag_handle.header_column_menuitem, 'header column');

  const visibleMenuItems = blockMenuItems.filter((item) =>
    !isMulti && matchesQuery(query, message(editor.services, item.label), message({ language: 'en' }, item.label), ...item.keywords),
  );
  const visibleActions = actions.filter(({ label }) => matchesQuery(query, label));
  const hasCore = showTurnInto || showDuplicate || showDelete || showColors || showRowHeader || showColHeader || visibleMenuItems.length > 0;
  const hasAny = hasCore || visibleActions.length > 0;

  return (
    <DragHandleMenu>
      <MenuSearch label={searchLabel} query={query} onQuery={setQuery} />
      {showTurnInto && <TurnInto editor={editor} blockId={block.id} />}
      {showDuplicate && (
        <Item
          className="bn-menu-item"
          onClick={() => {
            duplicateBlocks(editor, targetIds);
            clearSelectedBlockIds(editor);
          }}
        >
          {duplicateLabel}
        </Item>
      )}
      {showDelete &&
        (isMulti ? (
          <Item
            className="bn-menu-item"
            onClick={() => {
              editor.removeBlocks(targetIds);
              clearSelectedBlockIds(editor);
            }}
          >
            {drag_handle.delete_menuitem}
          </Item>
        ) : (
          <RemoveBlockItem>{drag_handle.delete_menuitem}</RemoveBlockItem>
        ))}
      {showColors && <BlockColorsItem>{drag_handle.colors_menuitem}</BlockColorsItem>}
      {showRowHeader && <TableRowHeaderItem>{drag_handle.header_row_menuitem}</TableRowHeaderItem>}
      {showColHeader && <TableColumnHeaderItem>{drag_handle.header_column_menuitem}</TableColumnHeaderItem>}
      {visibleMenuItems.map((item) => (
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
      {hasCore && visibleActions.length > 0 && <Divider className="bn-menu-divider" />}
      {visibleActions.map(({ id, label, isBlocked, run }) => (
        <Item
          key={id}
          className="bn-menu-item"
          onClick={() => {
            if (!isBlocked && !isMulti) {
              // 그림처럼 글이 없으면 블록으로 고른다
              if (Array.isArray(block.content)) selectBlockText(editor, block.id);
              else setSelectedBlockIds(editor, [block.id]);
            }
            // 고른 글이 화면에 놓인 다음에 앱이 읽는다
            requestAnimationFrame(run);
          }}
        >
          {label}
        </Item>
      ))}
      {!hasAny && <div className="dd-menu-empty">{message(editor.services, 'handle.emptyActions')}</div>}
    </DragHandleMenu>
  );
}

/** 이 블록을 다른 종류로. 지금 종류에는 표시가 붙는다 */
function TurnInto({ editor, blockId }: EditorUiProps & { blockId: string }) {
  const { Root, Trigger, Dropdown, Item } = useComponentsContext()!.Generic.Menu;
  const portalElement = usePortalElement();
  const block = editor.getBlock(blockId);
  if (!block) return null;
  const { props } = block as { props: Record<string, unknown> };
  const types = [
    ...blockTypeSelectItems(editor).map(({ name, type, props: next }) => ({ name, turnInto: type, props: next as Record<string, unknown> | undefined })),
    ...shownItems(editor).flatMap(({ label, turnInto }) => (turnInto ? [{ name: message(editor.services, label), turnInto, props: undefined }] : [])),
    // 종류를 바꾸는 일은 글이 든 블록에만, 감싸는 일은 그림 같은 블록에도 한다
  ].filter(({ turnInto }) => typeof turnInto === 'function' || Array.isArray(block.content));
  const change = (turnInto: string | ((editor: DocumentEditor) => void), next?: Record<string, unknown>) => {
    if (typeof turnInto === 'string') return void editor.updateBlock(blockId, { type: turnInto, props: next } as Parameters<typeof editor.updateBlock>[1]);
    editor.setTextCursorPosition(blockId);
    turnInto(editor);
  };
  return (
    <Root position="right" sub portalElement={portalElement}>
      <Trigger sub><Item className="bn-menu-item" subTrigger>{message(editor.services, 'action.turnInto')}</Item></Trigger>
      <Dropdown sub className="bn-menu-dropdown">
        {types.map(({ name, turnInto, props: next }) => (
          <Item
            key={`${name}:${JSON.stringify(next ?? {})}`}
            className="bn-menu-item"
            checked={turnInto === block.type && Object.entries(next ?? {}).every(([key, value]) => props[key] === value)}
            onClick={() => change(turnInto, next)}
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
