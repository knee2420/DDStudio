import { Pressable } from 'design-kit/core/inputs/pressable';
import { useComponentsContext, usePortalElement } from '@blocknote/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { message } from '../../../browser/messages';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { SyncedPlace, SyncedPlaces } from '../../../common/services';
import { copyReference } from './copyReference';

/** 복사했다는 표시를 이만큼 보인다 */
const COPIED_FOR = 2000;

interface SyncedToolbarProps {
  editor: DocumentEditor;
  /** 원본이 있는 곳 */
  location: { target: string; block: string };
  isOriginal?: boolean;
  /** 커서가 안에 있는지. 도구가 보이기 시작할 때 이어진 문서를 센다 */
  isActive?: boolean;
  /** 동기화를 푼다. 풀 수 없으면 비운다 */
  onRelease?: () => void;
  onRemove: () => void;
}

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

/** 동기화 블록의 오른쪽 위에 뜨는 도구: 이어진 문서, 복사, 더 보기 */
export function SyncedToolbar({ editor, location, isOriginal = false, isActive = false, onRelease, onRemove }: SyncedToolbarProps) {
  const { Root, Trigger, Dropdown, Item, Label } = useComponentsContext()!.Generic.Menu;
  const portalElement = usePortalElement();
  const { services } = editor;
  const { target, block } = location;
  const bar = useRef<HTMLDivElement>(null);
  const [places, setPlaces] = useState<SyncedPlaces | null>(null);
  const [openMenus, setOpenMenus] = useState(0);
  const [isCopied, setCopied] = useState(false);
  const refresh = useRef(() => {});
  const onOpenChange = (open: boolean) => {
    setOpenMenus((count) => Math.max(0, count + (open ? 1 : -1)));
    // 도구가 뜬 뒤에 다른 문서에 붙여 넣었을 수 있다
    if (open) refresh.current();
  };

  // 문서마다 여러 개일 수 있어서 도구가 보일 때만 센다
  useEffect(() => {
    let current = true;
    const box = bar.current!.parentElement!;
    const count = () => void services.findSyncedPlaces?.({ target, block }).then((found) => current && setPlaces(found), () => undefined);
    refresh.current = count;
    if (isActive) count();
    box.addEventListener('pointerenter', count);
    box.addEventListener('focusin', count);
    return () => {
      current = false;
      box.removeEventListener('pointerenter', count);
      box.removeEventListener('focusin', count);
    };
  }, [services, target, block, isActive]);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_FOR);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const count = places?.copies.length ?? 0;
  const originalName = places?.original.name ?? target;
  const title = isOriginal ? (count > 0 ? countText(editor, count) : message(services, places ? 'synced.none' : 'block.syncedSource')) : `${message(services, 'synced.original')}: ${originalName}`;
  const open = (place: Pick<SyncedPlace, 'target'>, isSource: boolean) => services.openDocument?.({ target: place.target, block: isSource ? block : null });
  const placeItem = (place: SyncedPlace, isSource: boolean) => (
    <Item key={`${isSource}:${place.target}`} className="bn-menu-item" onClick={() => open(place, isSource)}>
      <span className="dd-synced-place">
        {place.name}
        <small>{[isSource && message(services, 'synced.original'), place.isCurrent ? message(services, 'synced.current') : place.detail].filter(Boolean).join(' · ')}</small>
      </span>
    </Item>
  );

  return (
    <div ref={bar} className="dd-controls dd-synced-bar" contentEditable={false} data-open={openMenus > 0 || isCopied || undefined} onMouseDown={(event) => event.preventDefault()}>
      <div className="dd-synced-tools">
        {places ? (
          <Root position="bottom-end" portalElement={portalElement} onOpenChange={onOpenChange}>
            <Trigger>
              <Pressable className="dd-synced-title">
                <Icon>{isOriginal ? <path d="M17 7 7 17M7 8v9h9" /> : <path d="M7 17 17 7M8 7h9v9" />}</Icon>
                <span>{title}</span>
                <Icon><path d="m6 9 6 6 6-6" /></Icon>
              </Pressable>
            </Trigger>
            <Dropdown className="bn-menu-dropdown">
              {placeItem(places.original, true)}
              {places.copies.map((place) => placeItem(place, false))}
            </Dropdown>
          </Root>
        ) : (
          <Pressable className="dd-synced-title" title={message(services, 'embed.open')} disabled={services.findSyncedPlaces !== undefined} onClick={() => services.openDocument?.(location)}>
            <span>{title}</span>
          </Pressable>
        )}
        <Pressable title={message(services, isCopied ? 'synced.copied' : 'synced.copy')} aria-label={message(services, 'synced.copy')} onClick={() => void copyReference(editor, location).then(() => setCopied(true))}>
          <Icon>{isCopied ? <path d="m5 12 5 5L20 7" /> : <path d="M9 9h11v11H9zM5 15H4V4h11v1" />}</Icon>
        </Pressable>
        {isCopied && <span role="status">{message(services, 'synced.copied')}</span>}
        {editor.isEditable && (
          <Root position="bottom-end" portalElement={portalElement} onOpenChange={onOpenChange}>
            <Trigger>
              <Pressable aria-label={message(services, 'synced.more')}>
                <Icon><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" /></Icon>
              </Pressable>
            </Trigger>
            <Dropdown className="bn-menu-dropdown">
              {onRelease && isOriginal && count > 0 && <Label className="bn-menu-label">{message(services, 'synced.releaseHint')}</Label>}
              {onRelease && <Item className="bn-menu-item" onClick={onRelease}>{message(services, 'synced.release')}</Item>}
              <Item className="bn-menu-item" onClick={onRemove}>{message(services, 'action.delete')}</Item>
            </Dropdown>
          </Root>
        )}
      </div>
    </div>
  );
}

/** 한국어는 "2개 문서에 동기화", 영어는 "2 synced documents" */
const countText = ({ services }: DocumentEditor, count: number) => `${count}${services.language === 'en' ? ' ' : ''}${message(services, 'synced.copies')}`;
