import './materials.css';
import { mentionQuery } from 'comment';
import type { CommentMaterial } from 'contracts';
import { Chip } from 'design-kit/core/display/chip';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Menu } from 'design-kit/core/overlays/menu';
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type RefObject } from 'react';
import { OWN_DROP } from '../../base/browser/dropClaims';
import { workspaceFileUrl } from '../../platform/files/common/files';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../platform/notification/common/notification';
import { Icon } from '../../workbench/browser/icons';
import { FILES_DRAG_TYPE } from '../../workbench/contrib/files/common/explorer';
import { ISourcesService } from '../../workbench/contrib/sources/common/sources';
import { materialsOfDrag } from '../common/materialDrag';
import { IMaterialService } from '../services/materials/common/materials';

const isSame = (a: CommentMaterial, b: CommentMaterial): boolean => a.uri === b.uri && a.sourceId === b.sourceId && a.url === b.url && a.quote === b.quote;
export const withMaterials = (before: readonly CommentMaterial[], ...added: readonly CommentMaterial[]): CommentMaterial[] =>
  added.reduce<CommentMaterial[]>((all, each) => (all.some((own) => isSame(own, each)) ? all : [...all, each]), [...before]);

const iconOf = ({ url, sourceId, quote }: CommentMaterial): string => (url !== null ? 'globe' : quote ? 'quote' : sourceId !== null ? 'library' : 'file');
const isPicture = (uri: string | null): uri is string => uri !== null && /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(uri);

/** 붙인 자료 하나하나. 뺄 수 있다. 격자로 보면 그림이 함께 보인다 */
export function MaterialList({ materials, view = 'list', onRemove }: { materials: readonly CommentMaterial[]; view?: 'list' | 'grid'; onRemove?: (index: number) => void }) {
  if (materials.length === 0) return null;
  return (
    <ul className="app-materials" data-view={view} aria-label="붙인 자료">
      {materials.map((material, index) => (
        <li key={index} title={material.quote || material.detail || material.url || material.title}>
          {view === 'list' ? (
            <Chip removeLabel={`${material.title} 빼기`} onRemove={onRemove && (() => onRemove(index))}><Icon name={iconOf(material)} size={11} /><span>{material.title}</span></Chip>
          ) : (
            <>
              {isPicture(material.uri) ? <img src={workspaceFileUrl(material.uri)} alt="" /> : <Icon name={iconOf(material)} size={20} />}
              <span>{material.title}</span>
              {onRemove && <IconButton size="xs" label={`${material.title} 빼기`} onClick={() => onRemove(index)}><Icon name="close" size={11} /></IconButton>}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 파일 목록에서 끌어 온 것을 받는 자리 */
export const materialDrop = (onDrop: (materials: CommentMaterial[]) => void) => ({
  [OWN_DROP]: '',
  onDragOver: (event: DragEvent) => { if (event.dataTransfer.types.includes(FILES_DRAG_TYPE)) event.preventDefault(); },
  onDrop: (event: DragEvent) => {
    const dropped = materialsOfDrag(event.dataTransfer.getData(FILES_DRAG_TYPE));
    if (dropped.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    onDrop(dropped);
  },
});

/** 작업 폴더 밖의 것 붙이기. 파일은 사본을 두고, 웹은 주소만 */
export function AttachMenu({ onAttach }: { onAttach: (materials: CommentMaterial[]) => void }) {
  const sources = useService(ISourcesService);
  const notifications = useService(INotificationService);
  const [isWeb, setIsWeb] = useState(false);
  const [url, setUrl] = useState('');
  const address = URL.parse(url.trim());
  const isGood = address !== null && /^https?:$/.test(address.protocol);
  const upload = async () => onAttach((await sources.add(null)).map(({ sourceId, title }) => ({ title, quote: '', detail: '', uri: null, sourceId, url: null, anchor: null })));
  const attachWeb = () => {
    if (!isGood) return;
    onAttach([{ title: address.hostname + (address.pathname === '/' ? '' : address.pathname), quote: '', detail: '', uri: null, sourceId: null, url: address.href, anchor: null }]);
    setUrl('');
    setIsWeb(false);
  };
  return (
    <span className="app-attach">
      <Menu.Root>
        <Menu.Trigger render={<Button size="xs" variant="ghost" aria-label="자료 붙이기" title="컴퓨터의 파일이나 웹 링크 붙이기" />}><Icon name="plus" size={12} /></Menu.Trigger>
        <Menu.Portal><Menu.Positioner align="start"><Menu.Popup>
          <Menu.Item onClick={() => void upload().catch((error: unknown) => notifications.error(error))}><Icon name="file" size={13} /> 컴퓨터의 파일</Menu.Item>
          <Menu.Item onClick={() => setIsWeb(true)}><Icon name="globe" size={13} /> 웹 링크 · 동영상 주소</Menu.Item>
        </Menu.Popup></Menu.Positioner></Menu.Portal>
      </Menu.Root>
      {isWeb && (
        <span className="app-attach-web">
          <Input size="sm" autoFocus aria-label="붙일 주소" placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); attachWeb(); }
              if (event.key === 'Escape') { event.stopPropagation(); setIsWeb(false); }
            }}
          />
          <Button size="xs" variant="outline" disabled={!isGood} onClick={attachWeb}>붙이기</Button>
        </span>
      )}
    </span>
  );
}

export interface MentionPlace {
  text: string;
  cursor: number;
}
export interface MentionChoice {
  key: string;
  name: string;
  detail: string;
  icon: string;
  pick: () => void;
}
/** 글 쓰는 칸에서 `@`로 부르기. 자료는 늘 나오고, 쓰는 곳이 고를 것을 더 넣는다. 고른 자료는 이름을 글에 적지 않고 따로 붙인다 */
export function useMentions({ area, onAttach, more }: {
  area: RefObject<HTMLTextAreaElement | null>;
  onAttach: (material: CommentMaterial) => void;
  more?: (query: string, now: MentionPlace & { rest: MentionPlace }, place: (next: MentionPlace) => void) => MentionChoice[];
}, initial = '') {
  const materials = useService(IMaterialService);
  const [text, setText] = useState(initial);
  const [cursor, setCursor] = useState(initial.length);
  const [files, setFiles] = useState<readonly CommentMaterial[]>([]);
  const [chosen, setChosen] = useState(0);
  const [isClosed, setIsClosed] = useState(false);
  const asked = mentionQuery(text, cursor);
  const query = asked && !isClosed ? asked.query : null;
  const wanted = useRef(query);
  wanted.current = query;
  useEffect(() => {
    setChosen(0);
    if (query === null) return setFiles([]);
    materials.search(query).then((found) => wanted.current === query && setFiles(found), () => undefined);
  }, [materials, query]);

  const place = (next: MentionPlace) => {
    setText(next.text);
    setCursor(next.cursor);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(next.cursor, next.cursor);
    });
  };
  const rest = asked ? { text: text.slice(0, asked.start) + text.slice(cursor), cursor: asked.start } : { text, cursor };
  const choices: MentionChoice[] =
    query === null
      ? []
      : [...(more?.(query, { text, cursor, rest }, place) ?? []), ...files.map((material) => ({ key: material.uri!, name: material.title, detail: material.detail, icon: iconOf(material), pick: () => { onAttach(material); place(rest); } }))];
  /** 목록이 받은 글쇠면 참 */
  const onKey = (event: KeyboardEvent): boolean => {
    if (choices.length === 0) return false;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) setChosen((chosen + step + choices.length) % choices.length);
    else if (event.key === 'Enter' || event.key === 'Tab') choices[chosen]?.pick();
    else if (event.key === 'Escape') { event.stopPropagation(); setIsClosed(true); }
    else return false;
    event.preventDefault();
    return true;
  };
  return {
    text,
    clear: () => { setText(''); setCursor(0); },
    /** 단추로 부르기 */
    call: () => {
      const before = `${text}${/(^|\s)$/.test(text) ? '' : ' '}@`;
      setIsClosed(false);
      place({ text: before, cursor: before.length });
    },
    onKey,
    field: {
      value: text,
      onChange: ({ target }: { target: HTMLTextAreaElement }) => { setText(target.value); setCursor(target.selectionStart); setIsClosed(false); },
      onSelect: ({ currentTarget }: { currentTarget: HTMLTextAreaElement }) => setCursor(currentTarget.selectionStart),
    },
    menu: choices.length > 0 && (
      <ul className="app-mention-menu" role="listbox" aria-label="부를 이와 자료">
        {choices.map((choice, index) => (
          <li key={choice.key} role="option" aria-selected={index === chosen} onMouseEnter={() => setChosen(index)} onMouseDown={(event) => { event.preventDefault(); choice.pick(); }}>
            <Icon name={choice.icon} size={13} /> {choice.name}<small>{choice.detail}</small>
          </li>
        ))}
      </ul>
    ),
  };
}
