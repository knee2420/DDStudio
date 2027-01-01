import './treeView.css';
import { dragAndDropFeature, hotkeysCoreFeature, selectionFeature, syncDataLoaderFeature, type ItemInstance } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { ContextMenu } from 'design-kit/core/overlays/context-menu';
import { ChevronRight, FileText, Folder, FolderOpen, X } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { markFolders, type TreeEdgeMark, type TreeMark } from '../core/marks';
import { createTreeStore, type TreeNode, type TreeStore } from '../core/treeStore';
import type { TreeItem, TreeProvider } from '../core/types';
import { messagesFor, type Language, type Messages } from './messages';

export type TreeMenuEntry =
  | 'separator'
  | { id: string; label: string; onSelect: () => void; shortcut?: string; danger?: boolean; disabled?: boolean };

export interface TreeViewProps {
  provider: TreeProvider;
  /** 다시 읽기, 찾아가기, 이름 바꾸기 시작을 밖에서 부를 때 쓴다 */
  ref?: Ref<TreeStore>;
  label?: string;
  language?: Language;
  /** 처음에 펼칠 폴더. 저장해 둔 onExpandedChange 값을 그대로 넣으면 된다 */
  initialExpanded?: readonly string[];
  onExpandedChange?: (ids: readonly string[]) => void;
  /** 사용자가 고른 항목이 바뀔 때 */
  onSelect?: (items: readonly TreeItem[]) => void;
  /** 폴더가 아닌 항목을 누르거나 Enter로 열 때 */
  onOpen?: (item: TreeItem) => void;
  /** 우클릭 메뉴. 빈 곳을 누르면 빈 배열이 온다. 빈 배열을 돌려주면 메뉴를 열지 않는다 */
  menu?: (items: readonly TreeItem[]) => readonly TreeMenuEntry[];
  renderIcon?: (item: TreeItem, expanded: boolean) => ReactNode;
  renderLabel?: (item: TreeItem) => ReactNode;
  /** 항목 id마다 붙일 색과 글자. 위 폴더에는 점이 저절로 붙는다 (Provider에 getAncestors가 있을 때) */
  marks?: ReadonlyMap<string, TreeMark>;
  /** 항목 id마다 줄 왼쪽 가장자리에 붙일 보조 상태. 폴더 점 계산에서 제외된다 */
  edgeMarks?: ReadonlyMap<string, TreeEdgeMark>;
  /** 줄 오른쪽 끝 */
  renderBadge?: (item: TreeItem) => ReactNode;
  /** 지금 열려 있는 항목. 고른 것과 따로 짚는다 */
  currentId?: string | null;
  /** 끌 때 담을 것. 옮길 수 없는 목록에서도 끌어 내게 한다 */
  onDragOut?: (item: TreeItem, data: DataTransfer) => void;
  /** 바깥(컴퓨터의 폴더, 다른 화면)에서 끌어 온 것. 폴더 위에 잠깐 머물면 펼친다. null은 맨 위 */
  foreignDrop?: { accepts: (data: DataTransfer) => boolean; onDrop: (data: DataTransfer, folderId: string | null) => void };
  /** 항목이 하나도 없을 때 */
  empty?: ReactNode;
}

/** 바탕 트리가 요구하는 루트 id. 실제 항목 id와 겹치지 않는 글자를 쓴다 */
const ROOT = '\u0000root';
const toFolder = (id: string) => (id === ROOT ? null : id);

export function TreeView(props: TreeViewProps) {
  const { provider } = props;
  // Provider가 바뀌면 다른 트리이므로 처음부터 다시 만든다
  const keys = useRef({ provider, key: 0 });
  if (keys.current.provider !== provider) keys.current = { provider, key: keys.current.key + 1 };
  return <TreeBody key={keys.current.key} {...props} />;
}

function TreeBody({ provider, ref, label, language = 'ko', initialExpanded, onExpandedChange, onSelect, onOpen, menu, renderIcon, renderLabel, marks, edgeMarks, renderBadge, currentId, onDragOut, foreignDrop, empty }: TreeViewProps) {
  const text = messagesFor(language);
  const [store] = useState(() => createTreeStore(provider, { expanded: initialExpanded }));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  useImperativeHandle(ref, () => store, [store]);
  useEffect(() => store.connect(), [store]);

  const reported = useRef(state.expanded);
  useEffect(() => {
    if (reported.current === state.expanded) return;
    reported.current = state.expanded;
    onExpandedChange?.(state.expanded);
  }, [state.expanded, onExpandedChange]);

  const scroller = useRef<HTMLDivElement>(null);
  const expanded = useMemo(() => [...state.expanded], [state.expanded]);
  const selected = useMemo(() => [...state.selected], [state.selected]);
  const onRow = () => document.activeElement?.getAttribute('role') === 'treeitem';

  const activate = (node: TreeNode) => {
    if (!node.isFolder) onOpen?.(node);
    else store.setExpanded(state.expanded.includes(node.id) ? state.expanded.filter((id) => id !== node.id) : [...state.expanded, node.id]);
  };

  const tree = useTree<TreeNode | null>({
    rootItemId: ROOT,
    state: { expandedItems: expanded, selectedItems: selected },
    setExpandedItems: (next) => store.setExpanded(typeof next === 'function' ? next(expanded) : next),
    setSelectedItems: (next) => {
      const ids = typeof next === 'function' ? next([...store.getState().selected]) : next;
      store.select(ids);
      onSelect?.(ids.flatMap((id) => store.getState().items.get(id) ?? []));
    },
    getItemName: (item) => item.getItemData()?.label ?? '',
    isItemFolder: (item) => store.getState().items.get(item.getId())?.isFolder ?? false,
    dataLoader: {
      // 지워진 항목을 잠깐 물어볼 수 있다. undefined를 주면 바탕 트리가 던지므로 빈 자리를 준다
      getItem: (id) => store.getState().items.get(id) ?? { id, label: '', isFolder: false, parentId: null },
      getChildren: (id) => [...(store.getState().folders.get(toFolder(id))?.children ?? [])],
    },
    canReorder: false,
    canDrag: () => Boolean(provider.move) && store.getState().renaming === null,
    canDrop: (items, target) => store.canMove(items.map((item) => item.getId()), toFolder(target.item.getId())),
    onDrop: async (items, target) => void (await store.move(items.map((item) => item.getId()), toFolder(target.item.getId()))),
    canDragForeignDragObjectOver: (data) => foreignDrop?.accepts(data) ?? false,
    canDropForeignDragObject: (data) => foreignDrop?.accepts(data) ?? false,
    onDropForeignDragObject: (data, target) => foreignDrop?.onDrop(data, toFolder(target.item.getId())),
    ignoreHotkeysOnInputs: true,
    hotkeys: {
      customOpen: { hotkey: 'Enter', preventDefault: true, isEnabled: onRow, handler: (_event, instance) => choose(instance.getFocusedItem()) },
      customToggle: { hotkey: 'Space', preventDefault: true, isEnabled: onRow, handler: (_event, instance) => choose(instance.getFocusedItem()) },
      customRename: { hotkey: 'F2', preventDefault: true, isEnabled: onRow, handler: (_event, instance) => store.startRename(instance.getFocusedItem().getId()) },
    },
    scrollToItem: (item) => {
      const { index } = item.getItemMeta();
      if (index >= 0) virtual.scrollToIndex(index);
    },
    features: [syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature, dragAndDropFeature],
  });
  const choose = (item: ItemInstance<TreeNode | null>) => {
    const node = store.getState().items.get(item.getId());
    if (!node) return;
    tree.setSelectedItems([node.id]);
    activate(node);
  };

  // 바탕 트리는 내용이 바뀐 것을 스스로 알지 못한다
  useLayoutEffect(() => tree.rebuildTree(), [tree, state.folders, state.items]);

  // 색이나 표시만 바뀌면 줄은 그대로다. 줄이 수천 개일 때 모두 다시 셈하지 않는다
  const all = tree.getItems();
  const rows = useMemo(() => all.filter((item) => state.items.has(item.getId())), [all, state.items]);
  const keyOf = useCallback((index: number) => rows[index]!.getId(), [rows]);
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 28,
    overscan: 12,
    getItemKey: keyOf,
  });

  // 찾아간 항목이나 이름을 바꿀 항목이 화면 밖에 있으면 데려온다
  const target = state.renaming ?? (state.selected.length === 1 ? state.selected[0]! : null);
  const targetIndex = target === null ? -1 : rows.findIndex((row) => row.getId() === target);
  useEffect(() => {
    if (targetIndex >= 0) virtual.scrollToIndex(targetIndex);
    // 고른 항목이 바뀔 때만 움직인다. 목록이 늘었다고 화면을 옮기지 않는다
  }, [target, targetIndex >= 0]);

  const focusRow = (id: string) => {
    tree.getItemInstance(id).setFocused();
    tree.updateDomFocus();
  };

  const [menuEntries, setMenuEntries] = useState<readonly TreeMenuEntry[]>([]);
  const openMenu = (event: MouseEvent) => {
    const id = (event.target as Element).closest('[data-tree-id]')?.getAttribute('data-tree-id') ?? null;
    if (id !== null && !state.selected.includes(id)) tree.setSelectedItems([id]);
    if (id !== null) tree.getItemInstance(id).setFocused();
    const ids = id === null ? [] : store.getState().selected.includes(id) ? store.getState().selected : [id];
    setMenuEntries(menu?.(ids.flatMap((each) => store.getState().items.get(each) ?? [])) ?? []);
  };

  const folderMarks = useMemo(() => marks && markFolders(marks, (id) => provider.getAncestors?.(id) ?? []), [marks, provider]);

  const root = state.folders.get(null)!;
  const body = (
    <div ref={scroller} className="dd-nav-tree-scroll">
      <div {...tree.getContainerProps(label ?? text.tree)} aria-multiselectable aria-busy={root.status === 'loading'} className="dd-nav-tree" style={{ height: virtual.getTotalSize() }} data-drop={tree.getDragTarget()?.item.getId() === ROOT || undefined}>
        {virtual.getVirtualItems().map(({ index, start }) => {
          const item = rows[index]!;
          const id = item.getId();
          const node = state.items.get(id)!;
          const folder = state.folders.get(id);
          const isOpen = node.isFolder && item.isExpanded();
          const pending = state.pending.get(id);
          const mark = marks?.get(id);
          const ownEdge = edgeMarks?.get(id);
          const inheritedEdge =
            ownEdge !== undefined
              ? undefined
              : (provider.getAncestors?.(id) ?? [])
                  .map((ancestorId) => edgeMarks?.get(ancestorId))
                  .find((ancestorEdge) => ancestorEdge?.inherit);
          const edge = ownEdge ?? inheritedEdge;
          const edgeVariant = ownEdge ? (ownEdge.variant ?? 'full') : inheritedEdge ? 'inherited' : undefined;
          const inside = mark ? undefined : folderMarks?.get(id);
          const markLabel = mark?.label ?? (inside && text.markedInside.replace('{count}', String(inside.count)));
          const rowDescription = [edge?.label, markLabel].filter(Boolean).join(' · ') || undefined;
          const { onClick, ...rowProps } = item.getProps() as { onClick: (event: MouseEvent) => void };
          return (
            <div
              {...rowProps}
              key={id}
              data-index={index}
              data-tree-id={id}
              className="dd-nav-tree-row"
              data-pending={pending !== undefined || undefined}
              data-current={id === currentId || undefined}
              data-tone={(mark ?? inside)?.tone}
              data-edge={edge?.tone}
              data-edge-variant={edgeVariant}
              data-edge-pulse={edge?.pulse || undefined}
              title={edge?.label}
              aria-description={rowDescription}
              data-drop={item.isUnorderedDragTarget() || undefined}
              aria-busy={folder?.status === 'loading' || pending !== undefined || undefined}
              draggable={Boolean(provider.move ?? onDragOut) && state.renaming === null}
              {...(!provider.move && onDragOut && { onDragStart: (event: DragEvent) => onDragOut(node, event.dataTransfer) })}
              style={{ transform: `translateY(${start}px)`, paddingLeft: `calc(var(--dd-space-2) + ${item.getItemMeta().level} * 14px)` }}
              ref={(element) => {
                (rowProps as { ref?: (element: HTMLElement | null) => void }).ref?.(element);
                virtual.measureElement(element);
              }}
              onClick={(event) => {
                if (state.renaming === id) return;
                onClick(event);
                if (!node.isFolder && !event.ctrlKey && !event.metaKey && !event.shiftKey) onOpen?.(node);
              }}
            >
              <span className="dd-nav-tree-chevron" data-open={isOpen || undefined}>
                {folder?.status === 'loading' && isOpen ? <Spinner size="sm" label={text.loading} /> : node.isFolder && <ChevronRight size={13} />}
              </span>
              <span className="dd-nav-tree-icon">
                {renderIcon ? renderIcon(node, isOpen) : node.isFolder ? isOpen ? <FolderOpen size={14} /> : <Folder size={14} /> : <FileText size={14} />}
              </span>
              {state.renaming === id ? (
                <RenameInput store={store} node={node} text={text} onDone={focusRow} />
              ) : (
                <span className="dd-nav-tree-label">
                  {pending ?? (renderLabel ? renderLabel(node) : node.label)}
                  {node.detail && <span className="dd-nav-detail">{node.detail}</span>}
                </span>
              )}
              {folder?.status === 'error' && isOpen && (
                <span className="dd-nav-row-error" title={folder.error}>
                  {text.loadFailed}
                  <Button size="xs" variant="ghost" onClick={(event) => (event.stopPropagation(), store.refresh([id]))}>
                    {text.retry}
                  </Button>
                </span>
              )}
              {markLabel && (
                <span className="dd-nav-tree-mark" title={markLabel} aria-hidden>
                  {mark ? mark.letter : <span className="dd-nav-tree-dot" />}
                </span>
              )}
              {renderBadge && <span className="dd-nav-tree-badge">{renderBadge(node)}</span>}
            </div>
          );
        })}
      </div>
      {root.status === 'loading' && rows.length === 0 && (
        <p className="dd-nav-note" role="status">
          <Spinner size="sm" label={text.loading} /> {text.loading}
        </p>
      )}
      {root.status === 'ready' && root.children.length === 0 && <div className="dd-nav-note">{empty ?? text.treeEmpty}</div>}
    </div>
  );

  return (
    <div className="dd-nav" data-dd-kit>
      {root.status === 'error' && (
        <div className="dd-nav-problem" role="alert">
          <span>
            {text.loadFailed}: {root.error}
          </span>
          <Button size="xs" variant="ghost" onClick={() => store.refresh([null])}>
            {text.retry}
          </Button>
        </div>
      )}
      {state.problem !== null && (
        <div className="dd-nav-problem" role="alert">
          <span>{state.problem}</span>
          <IconButton size="xs" label={text.close} onClick={store.dismissProblem}>
            <X size={12} />
          </IconButton>
        </div>
      )}
      {menu ? (
        <ContextMenu.Root>
          <ContextMenu.Trigger className="dd-nav-menu-area" onContextMenuCapture={openMenu}>
            {body}
          </ContextMenu.Trigger>
          {menuEntries.length > 0 && (
            <ContextMenu.Portal>
              <ContextMenu.Positioner>
                <ContextMenu.Popup>
                  {menuEntries.map((entry, index) =>
                    entry === 'separator' ? (
                      <ContextMenu.Separator key={index} />
                    ) : (
                      <ContextMenu.Item key={entry.id} variant={entry.danger ? 'danger' : 'default'} disabled={entry.disabled} onClick={entry.onSelect}>
                        {entry.label}
                        {entry.shortcut && <span className="dd-context-menu-shortcut">{entry.shortcut}</span>}
                      </ContextMenu.Item>
                    ),
                  )}
                </ContextMenu.Popup>
              </ContextMenu.Positioner>
            </ContextMenu.Portal>
          )}
        </ContextMenu.Root>
      ) : (
        body
      )}
    </div>
  );
}

function RenameInput({ store, node, text, onDone }: { store: TreeStore; node: TreeNode; text: Messages; onDone: (id: string) => void }) {
  const [value, setValue] = useState(node.label);
  const input = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const problem = value.trim() === node.label ? null : store.validateName(node.id, value);

  useEffect(() => {
    // 메뉴에서 시작하면 메뉴가 닫히며 초점을 되돌리므로 그 뒤에 잡는다
    const timer = setTimeout(() => {
      input.current?.focus();
      // 파일이면 확장자를 뺀 이름만 골라 둔다
      const dot = node.isFolder ? -1 : node.label.lastIndexOf('.');
      input.current?.setSelectionRange(0, dot > 0 ? dot : node.label.length);
    }, 0);
    return () => clearTimeout(timer);
  }, [node.id]);

  const finish = (save: boolean, refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (save) void store.rename(node.id, value);
    else store.cancelRename();
    if (refocus) onDone(node.id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 키다
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !problem) finish(true, true);
    if (event.key === 'Escape') finish(false, true);
  };
  return (
    <span className="dd-nav-rename">
      <Input variant="plain"
        ref={input}
        value={value}
        aria-label={text.renameLabel}
        aria-invalid={problem !== null}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => finish(problem === null, false)}
        onClick={(event) => event.stopPropagation()}
      />
      {problem && (
        <span className="dd-nav-rename-problem" role="alert">
          {problem}
        </span>
      )}
    </span>
  );
}
