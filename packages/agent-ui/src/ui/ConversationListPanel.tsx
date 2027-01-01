import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Menu } from 'design-kit/core/overlays/menu';
import {
  Archive,
  ArchiveRestore,
  CornerDownRight,
  Mail,
  MailOpen,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useContext, useMemo, useState, useSyncExternalStore, type ComponentType } from 'react';
import type { ConversationSummary } from '../headless/conversationList';
import './agentUi.css';
import './conversationList.css';
import { ConversationListContext } from './context';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

export interface ConversationAction {
  id: string;
  label: string;
  icon?: ComponentType<{ size?: number }>;
  danger?: boolean;
  separatorBefore?: boolean;
  disabled?: boolean;
  onSelect: (item: ConversationSummary) => void;
}

export type ConversationFilterKind = 'chat' | 'inline' | 'all' | 'running';
export type ConversationSort = 'recent' | 'name';

export interface ConversationListPanelProps {
  /** 검색창을 열어 둘지 (제어형) */
  searchOpen?: boolean;
  onSearchOpenChange?: (open: boolean) => void;
  /** 외부(DB 본문) 검색으로 일치한 세션 ID 집합 */
  matchedIds?: ReadonlySet<string> | null;
  onSearchQueryChange?: (query: string) => void;
  /** 상단 [+ 새 대화] 버튼 숨김 여부 */
  hideNewButton?: boolean;
  /** 세션을 눌렀을 때 추가 콜백 */
  onSelect?: (id: string) => void;
  /** 행의 ⋮ 메뉴에 앱이 덧붙이는 동작 */
  extraActions?: (item: ConversationSummary) => readonly ConversationAction[];
}

function formatRelativeTime(timestamp: number, justNowLabel: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return justNowLabel;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
}

function baseLabel(uri: string): string {
  const trimmed = uri.replace(/\/+$/, '');
  const idx = trimmed.lastIndexOf('/');
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

function RenameInput({ title, onDone }: { title: string; onDone: (title?: string) => void }) {
  const m = useMessages();
  const [value, setValue] = useState(title);
  return (
    <Input
      size="sm"
      autoFocus
      aria-label={m.rename}
      value={value}
      onValueChange={setValue}
      onBlur={() => onDone(value)}
      onKeyDown={(event) => {
        // 한글을 조합하는 중의 엔터는 글자를 확정하는 키다
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') onDone(value);
        if (event.key === 'Escape') onDone();
      }}
    />
  );
}

/** 세션 행 ⋮ 메뉴와 상단 헤더 ⋮ 메뉴가 함께 쓸 수 있는 공통 메뉴 */
export function ConversationMenu({
  item,
  onRenameRequest,
  extraActions,
  align = 'end',
  onOpenChange,
}: {
  item: ConversationSummary;
  onRenameRequest?: () => void;
  extraActions?: readonly ConversationAction[];
  align?: 'start' | 'end';
  onOpenChange?: (open: boolean) => void;
}) {
  const m = useMessages();
  const list = useContext(ConversationListContext);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!list) return null;

  return (
    <>
      <Menu.Root onOpenChange={onOpenChange}>
        <Menu.Trigger render={<IconButton label={m.moreActions} icon={MoreVertical} />} />
        <Menu.Portal>
          <Menu.Positioner align={align} side="bottom">
            <Menu.Popup>
              {onRenameRequest && (
                <Menu.Item onClick={onRenameRequest}>
                  <Pencil size={13} aria-hidden /> {m.rename}
                </Menu.Item>
              )}
              <Menu.Item onClick={() => list.pin(item.id, !item.pinned)}>
                {item.pinned ? <PinOff size={13} aria-hidden /> : <Pin size={13} aria-hidden />} {item.pinned ? m.unpin : m.pin}
              </Menu.Item>
              <Menu.Item onClick={() => list.markUnread(item.id, !item.unread)}>
                {item.unread ? <MailOpen size={13} aria-hidden /> : <Mail size={13} aria-hidden />} {item.unread ? m.markRead : m.markUnread}
              </Menu.Item>
              <Menu.Item onClick={() => (item.archived ? list.unarchive(item.id) : list.archive(item.id))}>
                {item.archived ? <ArchiveRestore size={13} aria-hidden /> : <Archive size={13} aria-hidden />} {item.archived ? m.unarchive : m.archive}
              </Menu.Item>
              {extraActions && extraActions.length > 0 && (
                <>
                  <Menu.Separator />
                  {extraActions.map((action) => {
                    const ActionIcon = action.icon;
                    return (
                      <span key={action.id}>
                        {action.separatorBefore && <Menu.Separator />}
                        <Menu.Item disabled={action.disabled} onClick={() => action.onSelect(item)}>
                          {ActionIcon && <ActionIcon size={13} />} {action.label}
                        </Menu.Item>
                      </span>
                    );
                  })}
                </>
              )}
              <Menu.Separator />
              <Menu.Item onClick={() => setConfirmDelete(true)}>
                <Trash2 size={13} aria-hidden /> {m.delete}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <AlertDialog.Root open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Viewport>
            <AlertDialog.Popup>
              <AlertDialog.Title>{m.deleteTitle}</AlertDialog.Title>
              <AlertDialog.Description>{m.deleteWarning}</AlertDialog.Description>
              <AlertDialog.Footer>
                <AlertDialog.Close render={<Button variant="outline">{m.cancel}</Button>} />
                <AlertDialog.Close render={<Button variant="danger" onClick={() => list.remove(item.id)}>{m.delete}</Button>} />
              </AlertDialog.Footer>
            </AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}

function StatusSlot({ item }: { item: ConversationSummary }) {
  const m = useMessages();
  if (item.phase === 'running') {
    return (
      <span className="agent-working-dots" role="status" aria-label={m.toolRunning}>
        <i />
        <i />
        <i />
        <i />
      </span>
    );
  }
  if (item.phase === 'awaiting-approval') {
    return <Badge variant="warning">{m.waitingApproval}</Badge>;
  }
  if (item.unread) {
    return <span className="agent-unread-dot" aria-label={m.markUnread} />;
  }
  return <span className="agent-list-time">{formatRelativeTime(item.updatedAt, m.justNow)}</span>;
}

function SessionRow({
  item,
  active,
  nested = false,
  onSelect,
  extraActions,
}: {
  item: ConversationSummary;
  active: boolean;
  nested?: boolean;
  onSelect?: (id: string) => void;
  extraActions?: (item: ConversationSummary) => readonly ConversationAction[];
}) {
  const m = useMessages();
  const list = useContext(ConversationListContext)!;
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  if (renaming) {
    return (
      <div className="agent-list-item agent-list-renaming" data-nested={nested || undefined}>
        <RenameInput
          title={item.title}
          onDone={(next) => {
            setRenaming(false);
            if (next) list.rename(item.id, next);
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="agent-list-item"
      data-active={active || undefined}
      data-nested={nested || undefined}
      data-unread={item.unread || undefined}
      data-phase={item.phase}
      data-menu-open={menuOpen || undefined}
    >
      <Pressable
        className="agent-list-trigger"
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          list.open(item.id);
          onSelect?.(item.id);
        }}
      >
        {nested && <CornerDownRight size={12} className="agent-list-kind-icon" aria-hidden />}
        {!nested && item.kind === 'inline' && <Sparkles size={12} className="agent-list-kind-icon" aria-hidden />}
        {!nested && item.pinned && <Pin size={11} className="agent-list-pin-icon" aria-hidden />}
        <span className="agent-list-title">{item.title || m.newConversation}</span>
        {item.kind === 'inline' && item.targetUri && (
          <span className="agent-list-target">{baseLabel(item.targetUri)}</span>
        )}
      </Pressable>
      <span className="agent-list-slot">
        <StatusSlot item={item} />
      </span>
      <span className="agent-list-actions">
        <IconButton
          label={item.archived ? m.unarchive : m.archive}
          icon={item.archived ? ArchiveRestore : Archive}
          onClick={() => (item.archived ? list.unarchive(item.id) : list.archive(item.id))}
        />
        <ConversationMenu
          item={item}
          onOpenChange={setMenuOpen}
          onRenameRequest={() => {
            setMenuOpen(false);
            setRenaming(true);
          }}
          extraActions={extraActions?.(item)}
        />
      </span>
    </div>
  );
}

/** 실행 대시보드형 세션 목록. AgentUiProvider에 createConversationList를 넘겼을 때만 보인다 */
export function ConversationListPanel({
  searchOpen: controlledSearchOpen,
  onSearchOpenChange,
  matchedIds = null,
  onSearchQueryChange,
  hideNewButton = false,
  onSelect,
  extraActions,
}: ConversationListPanelProps = {}) {
  const m = useMessages();
  const list = useContext(ConversationListContext);
  const [internalSearchOpen, setInternalSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<ConversationFilterKind>('chat');
  const [sortBy, setSortBy] = useState<ConversationSort>('recent');

  const searchOpen = controlledSearchOpen ?? internalSearchOpen;
  const setSearchOpen = (next: boolean) => {
    setInternalSearchOpen(next);
    onSearchOpenChange?.(next);
    if (!next) {
      setQuery('');
      onSearchQueryChange?.('');
    }
  };

  const state = useSyncExternalStore(
    list ? list.subscribe : () => () => undefined,
    list ? list.getState : () => null,
    list ? list.getState : () => null,
  );

  const hasNonChat = useMemo(
    () => (state?.items ?? []).some((item) => item.kind !== 'chat' && item.kind !== 'subagent'),
    [state?.items],
  );

  const { roots, childrenByParent, archived } = useMemo(() => {
    if (!state) return { roots: [], childrenByParent: new Map<string, ConversationSummary[]>(), archived: [] };
    const q = query.trim().toLowerCase();
    const matchesQuery = (item: ConversationSummary) => {
      if (!q) return true;
      if (item.title.toLowerCase().includes(q) || item.targetUri.toLowerCase().includes(q)) return true;
      return matchedIds ? matchedIds.has(item.id) : false;
    };
    const matchesKind = (item: ConversationSummary) => {
      if (filterKind === 'all') return true;
      if (filterKind === 'running') return item.phase !== 'idle';
      if (filterKind === 'inline') return item.kind === 'inline';
      return item.kind === 'chat' || item.kind === 'subagent';
    };
    const sorter = (a: ConversationSummary, b: ConversationSummary) => {
      if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
      if (sortBy === 'name') return (a.title || m.newConversation).localeCompare(b.title || m.newConversation);
      return b.updatedAt - a.updatedAt;
    };

    const activeItems = state.items.filter((item) => !item.archived && matchesKind(item));
    const archivedItems = state.items.filter((item) => item.archived && (filterKind === 'running' || matchesKind(item)) && matchesQuery(item)).sort(sorter);

    const activeIds = new Set(activeItems.map((i) => i.id));
    const childMap = new Map<string, ConversationSummary[]>();
    const topLevel: ConversationSummary[] = [];

    for (const item of activeItems) {
      if (item.parentId && activeIds.has(item.parentId)) {
        const listForParent = childMap.get(item.parentId) ?? [];
        listForParent.push(item);
        childMap.set(item.parentId, listForParent);
      } else {
        topLevel.push(item);
      }
    }

    const filteredRoots = topLevel
      .filter((item) => {
        if (matchesQuery(item)) return true;
        const kids = childMap.get(item.id);
        return Boolean(kids?.some(matchesQuery));
      })
      .sort(sorter);

    for (const [pid, kids] of childMap) {
      childMap.set(pid, kids.filter(matchesQuery).sort((a, b) => a.updatedAt - b.updatedAt));
    }
    return { roots: filteredRoots, childrenByParent: childMap, archived: archivedItems };
  }, [state, query, matchedIds, filterKind, sortBy, m.newConversation]);

  if (!list || !state) return null;

  const filterLabel: Record<ConversationFilterKind, string> = {
    chat: m.filterChat,
    inline: m.filterInline,
    all: m.filterAll,
    running: m.filterRunning,
  };

  return (
    <div className="agent-list" role="navigation" aria-label={m.conversations}>
      {!hideNewButton && (
        <Button
          size="sm"
          variant="outline"
          className="agent-list-new"
          onClick={() => {
            list.create();
            onSelect?.(list.getState().currentId);
          }}
        >
          <Plus size={14} aria-hidden />
          {m.newConversation}
        </Button>
      )}
      {searchOpen && (
        <div className="agent-list-search">
          <Input
            size="sm"
            autoFocus
            value={query}
            placeholder={m.searchConversations}
            aria-label={m.searchConversations}
            onValueChange={(next) => {
              setQuery(next);
              onSearchQueryChange?.(next);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSearchOpen(false);
            }}
          />
        </div>
      )}
      <div className="agent-list-head">
        <span>{m.conversations}{filterKind !== 'chat' && ` · ${filterLabel[filterKind]}`}</span>
        <span className="agent-list-head-actions">
          <IconButton label={m.searchConversations} icon={Search} onClick={() => setSearchOpen(!searchOpen)} />
          <Menu.Root>
            <Menu.Trigger render={<IconButton label={m.filterAll} icon={SlidersHorizontal} />} />
            <Menu.Portal>
              <Menu.Positioner align="end" side="bottom">
                <Menu.Popup>
                  <Menu.Item onClick={() => setFilterKind('chat')}>{filterKind === 'chat' ? '✓ ' : ''}{m.filterChat}</Menu.Item>
                  {hasNonChat && (
                    <Menu.Item onClick={() => setFilterKind('inline')}>{filterKind === 'inline' ? '✓ ' : ''}{m.filterInline}</Menu.Item>
                  )}
                  <Menu.Item onClick={() => setFilterKind('running')}>{filterKind === 'running' ? '✓ ' : ''}{m.filterRunning}</Menu.Item>
                  <Menu.Item onClick={() => setFilterKind('all')}>{filterKind === 'all' ? '✓ ' : ''}{m.filterAll}</Menu.Item>
                  <Menu.Separator />
                  <Menu.Item onClick={() => setSortBy('recent')}>{sortBy === 'recent' ? '✓ ' : ''}{m.sortRecent}</Menu.Item>
                  <Menu.Item onClick={() => setSortBy('name')}>{sortBy === 'name' ? '✓ ' : ''}{m.sortName}</Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </span>
      </div>
      <div className="agent-list-scroll">
        {roots.length === 0 ? (
          <p className="agent-list-empty">{m.emptySearch}</p>
        ) : (
          roots.map((item) => {
            const children = childrenByParent.get(item.id) ?? [];
            return (
              <div key={item.id} className="agent-list-group">
                <SessionRow item={item} active={item.id === state.currentId} onSelect={onSelect} extraActions={extraActions} />
                {children.map((child) => (
                  <SessionRow key={child.id} item={child} active={child.id === state.currentId} nested onSelect={onSelect} extraActions={extraActions} />
                ))}
              </div>
            );
          })
        )}
        {archived.length > 0 && (
          <Disclosure className="agent-list-archived" summary={<span className="agent-note">{m.archived} ({archived.length})</span>}>
            {archived.map((item) => (
              <SessionRow key={item.id} item={item} active={item.id === state.currentId} onSelect={onSelect} extraActions={extraActions} />
            ))}
          </Disclosure>
        )}
      </div>
    </div>
  );
}
