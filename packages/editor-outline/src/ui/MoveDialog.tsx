import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useMemo, useState } from 'react';
import type { NodeId, OutlineNode } from '../core';
import { useOutline, useRoots } from './context';

interface Destination {
  id: NodeId;
  text: string;
  depth: number;
  /** 어디에 있는 불릿인지 알아보게 하는 상위 불릿들 */
  trail: string;
}

/** 한 번에 보일 개수. 큰 문서에서는 검색으로 좁힌다. */
const LIMIT = 200;

function findDestinations(roots: OutlineNode[], moving: ReadonlySet<NodeId>, query: string, emptyLabel: string): Destination[] {
  const needle = query.trim().toLowerCase();
  const found: Destination[] = [];
  const walk = (nodes: OutlineNode[], depth: number, trail: string[]) => {
    for (const node of nodes) {
      if (moving.has(node.id)) continue; // 자신과 그 하위로는 옮길 수 없다
      const text = node.text.trim() || emptyLabel;
      if (node.nodeType !== 'divider' && text.toLowerCase().includes(needle)) found.push({ id: node.id, text, depth, trail: trail.join(' › ') });
      walk(node.children, depth + 1, [...trail, text]);
    }
  };
  walk(roots, 0, []);
  return found;
}

export function MoveDialog({ ids, onClose }: { ids: NodeId[]; onClose: () => void }) {
  const { store, t } = useOutline();
  const roots = useRoots();
  const [query, setQuery] = useState('');
  const destinations = useMemo(() => findDestinations(roots, new Set(ids), query, t('emptyBullet')), [roots, ids, query, t]);
  const moveTo = (targetId: NodeId | null) => {
    store.getState().moveNodes(ids, targetId, 'inside');
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup data-outline-overlay>
            <Dialog.Title>{t('moveTitle', { count: ids.length })}</Dialog.Title>
            <Dialog.Description>{t('moveHint')}</Dialog.Description>
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('moveSearch')} aria-label={t('moveSearch')} />
            <div className="dd-outline-destinations">
              <Pressable onClick={() => moveTo(null)}>{t('moveTop')}</Pressable>
              {destinations.slice(0, LIMIT).map(({ id, text, depth, trail }) => (
                <Pressable key={id} onClick={() => moveTo(id)} style={{ paddingLeft: 8 + (query ? 0 : depth * 14) }}>
                  {text}
                  {query && trail && <small>{trail}</small>}
                </Pressable>
              ))}
              {destinations.length === 0 && <p>{t('moveNone')}</p>}
              {destinations.length > LIMIT && <p>{t('moveMore', { count: destinations.length - LIMIT })}</p>}
            </div>
            <Dialog.Footer>
              <Button variant="outline" onClick={onClose}>{t('close')}</Button>
            </Dialog.Footer>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
