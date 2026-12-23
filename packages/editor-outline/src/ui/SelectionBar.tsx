import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { CheckCircle2, Copy, MoveRight, Shapes, Trash2, X } from 'lucide-react';
import type { NodeId } from '../core';
import { useOutline } from './context';
import { TURN_INTO, useActions } from './useActions';

/** 여러 불릿을 골랐을 때 아래에 뜨는 막대 */
export function SelectionBar({ ids, onMove }: { ids: NodeId[]; onMove: (ids: NodeId[]) => void }) {
  const { store, t } = useOutline();
  const actions = useActions();
  const state = store.getState();
  return (
    <div className="dd-outline-selection" role="toolbar" aria-label={t('selected', { count: ids.length })} data-row-control>
      <strong>{t('selected', { count: ids.length })}</strong>
      <Button size="sm" variant="ghost" onClick={() => state.setNodesCompleted(ids)}><CheckCircle2 size={14} /> {t('complete')}</Button>
      <Button size="sm" variant="ghost" onClick={() => state.duplicateNodes(ids)}><Copy size={14} /> {t('duplicate')}</Button>
      <Button size="sm" variant="ghost" onClick={() => onMove(ids)}><MoveRight size={14} /> {t('move')}</Button>
      <Menu.Root>
        <Menu.Trigger render={<Button size="sm" variant="ghost" />}><Shapes size={14} /> {t('turnInto')}</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="top">
            <Menu.Popup data-outline-overlay>
              {TURN_INTO.map(({ value, label }) => <Menu.Item key={value} onClick={() => actions.turnInto(ids, value)}>{t(label)}</Menu.Item>)}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <Button size="sm" variant="ghost" onClick={() => void actions.remove(ids)}><Trash2 size={14} /> {t('delete')}</Button>
      <Button size="sm" variant="ghost" aria-label={t('clearSelection')} title={t('clearSelection')} onClick={() => state.clearSelection()}><X size={14} /></Button>
    </div>
  );
}
