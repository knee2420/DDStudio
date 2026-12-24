import type { ContextItem } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { TargetText } from '../../../browser/activityRow';
import { IComposerContext, ROLES } from '../common/chatService';

const ICONS: Readonly<Record<string, string>> = { folder: 'folder', source: 'library', selection: 'quote' };
const statsOf = ({ stats }: ContextItem) => stats && `${stats.files}개 ${stats.pages}쪽`;

/** 보낸 말에 붙어 있던 것 */
export function SentChips({ items }: { items: readonly ContextItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="app-chips" aria-label="붙인 것">
      {items.map((item) => (
        <li key={item.id}><Icon name={ICONS[item.kind] ?? 'file'} size={12} /><small>{ROLES[item.role].label}</small><TargetText target={item.target}>{item.preview}</TargetText></li>
      ))}
    </ul>
  );
}

/** 입력칸에 붙인 것. 쓰임을 고르고 뺀다 */
export function ComposerChips() {
  const context = useService(IComposerContext);
  const items = useObservable(context.items);
  if (items.length === 0) return null;
  return (
    <ul className="app-chips" aria-label="붙인 것">
      {items.map((item) => (
        <li key={item.id}>
          <Icon name={ICONS[item.kind] ?? 'file'} size={12} />
          <Menu.Root>
            <Menu.Trigger render={<button type="button" className="app-chip-role" aria-label={`${item.preview}의 쓰임`} />}>{ROLES[item.role].label}{item.use === 'only' && ' · 이것만'}</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner align="start" side="top">
                <Menu.Popup>
                  {(Object.keys(ROLES) as ContextItem['role'][]).map((role) => (
                    <Menu.Item key={role} title={ROLES[role].detail} onClick={() => context.update(item.id, { role })}>{item.role === role && '✓ '}{ROLES[role].label}</Menu.Item>
                  ))}
                  {item.role === 'material' && (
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
          {item.stats && <small>{statsOf(item)}</small>}
          <Button size="icon" variant="ghost" aria-label={`${item.preview} 빼기`} onClick={() => context.remove(item.id)}><Icon name="close" size={12} /></Button>
        </li>
      ))}
    </ul>
  );
}
