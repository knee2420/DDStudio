import { Menu } from 'design-kit/core/overlays/menu';
import type { ReactNode } from 'react';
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

export function OutlineMenu({ item, ids, x, y, onMove, onClose }: OutlineMenuProps) {
  const { store, host, t } = useOutline();
  const actions = useActions();
  const { id, node } = item;
  const isSingle = ids.length === 1;
  const canFold = !isSingle || item.hasChildren;
  const isChoice = isSingle && node.nodeType === 'choice';
  const isDone = isSingle && node.isCompleted;
  const extra = host.menuItems?.(ids) ?? [];

  const entry = (label: string, run: () => void, options: { shortcut?: string; danger?: boolean; disabled?: boolean } = {}): ReactNode => (
    <Menu.Item key={label} variant={options.danger ? 'danger' : 'default'} disabled={options.disabled} onClick={run}>
      {label}
      {options.shortcut && <Menu.Shortcut>{options.shortcut}</Menu.Shortcut>}
    </Menu.Item>
  );

  return (
    <Menu.Root open onOpenChange={(open) => !open && onClose()}>
      <Menu.Portal>
        <Menu.Positioner anchor={{ getBoundingClientRect: () => new DOMRect(x, y, 0, 0) }} align="start" sideOffset={4}>
          <Menu.Popup data-outline-overlay aria-label={t('menu')} finalFocus={false}>
            {!isSingle && <div className="dd-outline-menu-count">{t('selected', { count: ids.length })}</div>}
            {entry(t(isChoice ? (isDone ? 'unchoose' : 'choose') : isDone ? 'uncomplete' : 'complete'), () => store.getState().setNodesCompleted(ids), { shortcut: 'Ctrl+Enter' })}
            {isSingle && entry(t(node.note ? 'noteEdit' : 'noteAdd'), () => store.getState().startNoteEdit(id), { shortcut: 'Shift+Enter' })}
            {isSingle && actions.canAttach && entry(t('attach'), () => actions.pickFile(id))}
            <Menu.Separator />
            {entry(t('duplicate'), () => store.getState().duplicateNodes(ids))}
            {entry(t('move'), () => onMove(ids))}
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>{t('turnInto')}</Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner>
                  <Menu.Popup data-outline-overlay>{TURN_INTO.map(({ value, label }) => entry(t(label), () => actions.turnInto(ids, value)))}</Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.SubmenuRoot>
            <Menu.Separator />
            {entry(t('unfoldAll'), () => actions.foldAll(ids, false), { disabled: !canFold })}
            {entry(t('foldAll'), () => actions.foldAll(ids, true), { disabled: !canFold })}
            {(extra.length > 0 || host.copyNodeLink || host.exportText) && <Menu.Separator />}
            {isSingle && host.copyNodeLink && entry(t('copyLink'), () => actions.copyLink(id))}
            {host.exportText && entry(t('export'), () => actions.exportNodes(ids))}
            {extra.map(({ label, run }) => entry(label, run))}
            <Menu.Separator />
            {entry(t('delete'), () => void actions.remove(ids), { shortcut: isSingle ? 'Ctrl+Shift+Backspace' : 'Delete', danger: true })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
