import { Input } from 'design-kit/core/inputs/input';
import { Menu } from 'design-kit/core/overlays/menu';
import { useEffect, useState, type ReactNode } from 'react';
import type { FlattenedNode, NodeId } from '../core';
import { useOutline } from './context';
import { TURN_INTO, useActions } from './useActions';

interface OutlineMenuProps {
  item: FlattenedNode;
  /** 보통 하나. 여러 개를 골라 둔 상태에서 그중 하나의 메뉴를 열면 묶음 전체다. */
  ids: NodeId[];
  x: number;
  y: number;
  onMove: (ids: NodeId[]) => void;
  onClose: () => void;
}

const matches = (query: string, label: string): boolean => {
  const q = query.trim().toLowerCase();
  return !q || label.toLowerCase().includes(q);
};

export function OutlineMenu({ item, ids, x, y, onMove, onClose }: OutlineMenuProps) {
  const { store, host, t } = useOutline();
  const actions = useActions();
  const { id, node } = item;
  const isSingle = ids.length === 1;
  const canFold = !isSingle || item.hasChildren;
  const isChoice = isSingle && node.nodeType === 'choice';
  const isDone = isSingle && node.isCompleted;
  const extra = host.menuItems?.(ids) ?? [];
  const [query, setQuery] = useState('');

  useEffect(() => {
    setQuery('');
  }, [id]);

  const entry = (label: string, run: () => void, options: { shortcut?: string; danger?: boolean; disabled?: boolean } = {}): ReactNode =>
    matches(query, label) ? (
      <Menu.Item key={label} variant={options.danger ? 'danger' : 'default'} disabled={options.disabled} onClick={run}>
        {label}
        {options.shortcut && <Menu.Shortcut>{options.shortcut}</Menu.Shortcut>}
      </Menu.Item>
    ) : null;

  const completeEntry = entry(t(isChoice ? (isDone ? 'unchoose' : 'choose') : isDone ? 'uncomplete' : 'complete'), () => store.getState().setNodesCompleted(ids), { shortcut: 'Ctrl+Enter' });
  const noteEntry = isSingle ? entry(t(node.note ? 'noteEdit' : 'noteAdd'), () => store.getState().startNoteEdit(id), { shortcut: 'Shift+Enter' }) : null;
  const attachEntry = isSingle && actions.canAttach ? entry(t('attach'), () => actions.pickFile(id)) : null;
  const duplicateEntry = entry(t('duplicate'), () => store.getState().duplicateNodes(ids));
  const moveEntry = entry(t('move'), () => onMove(ids));
  const showTurnInto = matches(query, t('turnInto'));
  const unfoldEntry = entry(t('unfoldAll'), () => actions.foldAll(ids, false), { disabled: !canFold });
  const foldEntry = entry(t('foldAll'), () => actions.foldAll(ids, true), { disabled: !canFold });
  const linkEntry = isSingle && host.copyNodeLink ? entry(t('copyLink'), () => actions.copyLink(id)) : null;
  const exportEntry = host.exportText ? entry(t('export'), () => actions.exportNodes(ids)) : null;
  const extraEntries = extra.map(({ label, run }) => entry(label, run)).filter(Boolean);
  const deleteEntry = entry(t('delete'), () => void actions.remove(ids), { shortcut: isSingle ? 'Ctrl+Shift+Backspace' : 'Delete', danger: true });

  const group1 = [completeEntry, noteEntry, attachEntry].some(Boolean);
  const group2 = [duplicateEntry, moveEntry, showTurnInto].some(Boolean);
  const group3 = [unfoldEntry, foldEntry].some(Boolean);
  const group4 = Boolean(linkEntry || exportEntry || extraEntries.length > 0);
  const hasAny = group1 || group2 || group3 || group4 || Boolean(deleteEntry);

  return (
    <Menu.Root open onOpenChange={(open) => !open && onClose()}>
      <Menu.Portal>
        <Menu.Positioner anchor={{ getBoundingClientRect: () => new DOMRect(x, y, 0, 0) }} side="left" align="start" sideOffset={8}>
          <Menu.Popup data-outline-overlay aria-label={t('menu')} finalFocus={false}>
            <Input variant="plain"
              type="search"
              className="dd-menu-input"
              value={query}
              placeholder={t('menuSearch')}
              aria-label={t('menuSearch')}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // 화살표는 항목으로 내려가게 메뉴에 넘긴다
                if (!['Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) event.stopPropagation();
              }}
            />
            {!isSingle && <div className="dd-outline-menu-count">{t('selected', { count: ids.length })}</div>}
            {completeEntry}
            {noteEntry}
            {attachEntry}
            {group1 && (group2 || group3 || group4 || deleteEntry) && <Menu.Separator />}
            {duplicateEntry}
            {moveEntry}
            {showTurnInto && (
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger>{t('turnInto')}</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner>
                    <Menu.Popup data-outline-overlay>{TURN_INTO.map(({ value, label }) => entry(t(label), () => actions.turnInto(ids, value)))}</Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            )}
            {group2 && (group3 || group4 || deleteEntry) && <Menu.Separator />}
            {unfoldEntry}
            {foldEntry}
            {group3 && (group4 || deleteEntry) && <Menu.Separator />}
            {linkEntry}
            {exportEntry}
            {extraEntries}
            {group4 && deleteEntry && <Menu.Separator />}
            {deleteEntry}
            {!hasAny && <div className="dd-outline-menu-empty">{t('menuEmpty')}</div>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
