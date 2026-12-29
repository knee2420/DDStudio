import type { ContextItem } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { TargetText } from '../../../browser/activityRow';
import { IContextSourcesService } from '../../../browser/contextSources';
import { ROLES } from '../../../services/contextSources/common/contextSources';
import { IComposerContext } from '../common/chatService';

const ICONS: Readonly<Record<string, string>> = { folder: 'folder', source: 'library', selection: 'quote' };
const statsOf = ({ stats }: ContextItem) => stats && `${stats.files}개 ${stats.pages}쪽`;

/** 보낸 말에 붙어 있던 것과, 그때 입력창 위에 걸어 둔 것 */
export function SentChips({ items, notes }: { items: readonly ContextItem[]; notes: readonly string[] }) {
  return (
    <>
    {notes.length > 0 && <small className="app-sent-notes" aria-label="그때 볼 것">{notes.join(' · ')}</small>}
    {items.length > 0 && <ul className="app-chips" aria-label="붙인 것">
      {items.map((item) => (
        <li key={item.id}><Icon name={ICONS[item.kind] ?? 'file'} size={12} /><small>{ROLES[item.role].label}</small><TargetText target={item.target}>{item.preview}</TargetText>{placeOf(item) && <small>{placeOf(item)}</small>}</li>
      ))}
    </ul>}
    </>
  );
}

/** 어디의 얼마만큼인지. 「블록 3개 · 보고.md」 */
const placeOf = ({ kind, blocks, target }: ContextItem) => (kind === 'selection' ? [blocks !== null && `블록 ${blocks}개`, target.label].filter(Boolean).join(' · ') : null);

/** 입력칸에 붙인 것. 문서에서 지금 골라 둔 것은 점선으로 보이고, 고른 것을 따라 바뀐다 */
export function ComposerChips() {
  const context = useService(IComposerContext);
  const kept = useObservable(context.items);
  const picked = useObservable(context.picked);
  if (kept.length + picked.length === 0) return null;
  return (
    <ul className="app-chips" aria-label="붙인 것">
      {kept.map((item) => <ComposerChip key={item.id} item={item} />)}
      {picked.map((item) => <ComposerChip key={item.id} item={item} isPicked />)}
    </ul>
  );
}

/** 쓰임을 고르고 뺀다 */
function ComposerChip({ item, isPicked = false }: { item: ContextItem; isPicked?: boolean }) {
  const context = useService(IComposerContext);
  const sources = useService(IContextSourcesService);
  const setRole = (role: ContextItem['role']) => (isPicked ? context.keepPicked({ id: item.id, role }) : context.update(item.id, { role }));
  return (
    <li data-picked={isPicked || undefined} title={isPicked ? '문서에서 고른 것입니다. 보내면 함께 갑니다' : undefined}>
      <Icon name={ICONS[item.kind] ?? 'file'} size={12} />
      <Menu.Root>
        <Menu.Trigger render={<button type="button" className="app-chip-role" aria-label={`${item.preview}의 쓰임`} />}>{ROLES[item.role].label}{item.use === 'only' && ' · 이것만'}</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="start" side="top">
            <Menu.Popup>
              {(Object.keys(ROLES) as ContextItem['role'][]).map((role) => (
                <Menu.Item key={role} title={ROLES[role].detail} onClick={() => setRole(role)}>{item.role === role && '✓ '}{ROLES[role].label}</Menu.Item>
              ))}
              {!isPicked && item.role === 'material' && (
                <>
                  <Menu.Separator />
                  <Menu.Item onClick={() => context.update(item.id, { use: 'first' })}>{item.use === 'first' && '✓ '}이것부터 보기</Menu.Item>
                  <Menu.Item onClick={() => context.update(item.id, { use: 'only' })}>{item.use === 'only' && '✓ '}이것만 보기</Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <TargetText target={item.target}>{item.preview}</TargetText>
      {placeOf(item) && <small>{placeOf(item)}</small>}
      {item.stats && <small>{statsOf(item)}</small>}
      {isPicked
        ? <Button size="icon" variant="ghost" aria-label={`${item.preview} 붙여 두기`} title="붙여 두고 다른 곳을 더 고릅니다 (Ctrl+L)" onClick={() => context.keepPicked()}><Icon name="plus" size={12} /></Button>
        : <Button size="icon" variant="ghost" aria-label={`${item.preview} 고정`} title="이 대화 내내 보게 합니다" onClick={() => sources.pin(item) && context.remove(item.id)}><Icon name="pin" size={12} /></Button>}
      <Button size="icon" variant="ghost" aria-label={`${item.preview} 빼기`} onClick={() => (isPicked ? context.dropPicked() : context.remove(item.id))}><Icon name="close" size={12} /></Button>
    </li>
  );
}
