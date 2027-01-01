import type { DocumentSource } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Menu } from 'design-kit/core/overlays/menu';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useDragOver } from '../../../../base/browser/useDragOver';
import { useObservable } from '../../../../base/browser/useObservable';
import { dragMarkdown } from '../../../../editor/browser/documentDrops';
import { useModelText } from '../../../../editor/browser/useModelText';
import { nodeAt } from '../../../../editor/common/anchors';
import { readBlocks } from '../../../../editor/common/documentText';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { AppError } from '../../../../platform/ipc/common/appError';
import { INotificationService } from '../../../../platform/notification/common/notification';
import type { DocumentSideProps } from '../../../common/documentSides';
import { OpenLink } from '../../../common/links';
import { Icon } from '../../../browser/icons';
import { PlanNotice } from '../../../browser/planNotice';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { IDocumentIndex, type FoundDocument } from '../../../services/files/common/documentIndex';
import { FindCitation, ICitationsService } from '../../citations/common/citations';
import { FILES_DRAG_TYPE } from '../../files/common/explorer';
import { ISourcesService } from '../../sources/common/sources';
import { ILibraryService, isExcerpt, nameOf, readLibrary, textForLibrary, type LibraryEntry } from '../common/library';
import { litEntry } from './libraryLayer';

const ICONS: Readonly<Record<DocumentSource['kind'], string>> = { file: 'file', web: 'globe', citation: 'library', excerpt: 'quote' };
const ORIGINS: Readonly<Record<DocumentSource['origin'], string>> = { person: '내 밑줄', agent: 'AI', comment: '댓글' };

export function LibraryView(props: DocumentSideProps) {
  const entitlements = useService(IEntitlementService);
  const library = useService(ILibraryService);
  useObservable(entitlements.state);
  const hasOwn = useObservable(library.all).some(({ uri }) => uri === props.model.uri);
  // 요금제가 내려가도 모아 둔 것은 본다
  if (!entitlements.has('library') && !hasOwn) return <PlanNotice feature="library" detail="문서마다 자료를 모으고, 본문의 어디에 쓰였는지 보고, AI가 읽을 근거를 고릅니다." />;
  return <Library {...props} />;
}

function useEntries(model: DocumentSideProps['model']): LibraryEntry[] {
  const all = useObservable(useService(ILibraryService).all);
  const citations = useService(ICitationsService);
  const saved = useObservable(citations.all);
  const index = useService(IDocumentIndex);
  const text = useModelText(model);
  return useMemo(
    () => readLibrary(model.uri, textForLibrary(model.uri, model.text), all.filter(({ uri }) => uri === model.uri), { citation: (id) => citations.find(id), file: (target) => index.resolveNow(target, model.uri) }),
    [model, text, all, saved, citations, index],
  );
}

/** 커서가 있는 문단에 쓰인 자료 */
function useNearCursor(view: DocumentSideProps['view'], entries: readonly LibraryEntry[]): ReadonlySet<string> {
  const [near, setNear] = useState('');
  useEffect(() => {
    const writing = view?.writing.get();
    if (!writing) return;
    const read = () => { const place = writing.place(); setNear(place ? place.blockBefore + place.blockAfter : ''); };
    const subscription = writing.onDidMove(read);
    return () => subscription.dispose();
  }, [view]);
  return useMemo(() => new Set(near.trim() === '' ? [] : entries.filter(({ uses }) => uses.some(({ text }) => near.includes(text))).map(({ key }) => key)), [near, entries]);
}

function Library({ model, view }: DocumentSideProps) {
  const library = useService(ILibraryService);
  const notifications = useService(INotificationService);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<'file' | 'web' | null>(null);
  const over = useDragOver();
  const entries = useEntries(model);
  const near = useNearCursor(view, entries);
  const wanted = query.trim().toLowerCase();
  const shown = entries.filter(({ source }) => `${source.title} ${source.excerpt} ${source.fileUri ?? source.url ?? ''}`.toLowerCase().includes(wanted));
  const kept = entries.filter(({ isFound }) => !isFound).map(({ source }) => source);
  const included = kept.filter((source) => source.included);
  const report = (error: unknown) => notifications.error(error);
  const drop = async (data: DataTransfer) => {
    const files = data.getData(FILES_DRAG_TYPE);
    if (!files) return;
    for (const { id, isFolder } of JSON.parse(files) as { id: string; isFolder: boolean }[]) if (!isFolder && id !== model.uri) await library.add(model.uri, { kind: 'file', fileUri: id, title: nameOf(id) });
  };
  const groups = [
    { title: '원본 자료', entries: shown.filter((entry) => !isExcerpt(entry)) },
    { title: '인용과 따온 글', entries: shown.filter(isExcerpt) },
  ];
  return (
    <div
      className="app-library" data-over={over.isOver || undefined}
      onDragOver={(event) => { if (event.dataTransfer.types.includes(FILES_DRAG_TYPE)) { event.preventDefault(); over.enter(); } }}
      onDragLeave={over.leave}
      onDrop={(event) => { event.preventDefault(); over.end(); void drop(event.dataTransfer).catch(report); }}
    >
      <div className="app-library-bar"><Input size="sm" type="search" aria-label="서재에서 찾기" placeholder="서재에서 찾기" value={query} onChange={(event) => setQuery(event.target.value)} /><AddMenu model={model} onPick={setAdding} /></div>
      {adding === 'file' && <PickFile model={model} taken={kept} onClose={() => setAdding(null)} />}
      {adding === 'web' && <AddWeb model={model} onClose={() => setAdding(null)} />}
      {kept.length > 0 && (
        <label className="app-library-all"><Checkbox aria-label="모두 AI 근거로" checked={included.length === kept.length} indeterminate={included.length > 0 && included.length < kept.length} onCheckedChange={(on) => void library.include(kept.map((source) => source.documentSourceId), on).catch(report)} /> AI가 읽을 근거 {included.length}/{kept.length}</label>
      )}
      {groups.map(({ title, entries: own }) => own.length > 0 && <section key={title} aria-label={title}><h4>{title} <Badge variant="accent">{own.length}</Badge></h4><ul>{own.map((entry) => <Row key={entry.key} entry={entry} isNear={near.has(entry.key)} model={model} view={view} />)}</ul></section>)}
      {shown.length === 0 && adding === null && <p className="app-empty">{wanted ? '맞는 자료가 없습니다' : '자료를 끌어다 놓거나 +로 더하세요. 본문에 적은 링크와 인용은 저절로 나옵니다'}</p>}
    </div>
  );
}

const quoteOf = (text: string): string => `\n\n> ${text.replaceAll('\n', '\n> ')}\n\n`;

function Row({ entry, isNear, model, view }: { entry: LibraryEntry; isNear: boolean } & DocumentSideProps) {
  const { source, uses, isFound } = entry;
  const library = useService(ILibraryService);
  const citations = useService(ICitationsService);
  const commands = useService(ICommandService);
  const notifications = useService(INotificationService);
  const at = useRef(-1);
  const report = (error: unknown) => notifications.error(error);
  const citation = source.citationId === null ? undefined : citations.find(source.citationId);
  useEffect(() => () => litEntry.set(null), []);
  const light = () => litEntry.set(isOutline(model.uri) || uses.length === 0 ? null : { uri: model.uri, anchors: uses.flatMap((use) => nodeAt(model.uri, model.text, use) ?? []) });
  const nextUse = () => {
    if (uses.length === 0 || !view) return;
    at.current = (at.current + 1) % uses.length;
    const use = uses[at.current]!;
    const block = isOutline(model.uri) ? readBlocks(model.uri, model.text).find(({ text }) => text.includes(use.text)) : null;
    const anchor = block ? { kind: 'node' as const, nodeId: block.nodeId, range: null } : nodeAt(model.uri, model.text, use);
    if (anchor) view.reveal(anchor);
  };
  const open = () => {
    const [uri, sourceId, url] = [source.fileUri ?? citation?.uri ?? null, source.sourceId ?? citation?.sourceId ?? null, source.url ?? citation?.url ?? (citation?.doi ? `https://doi.org/${citation.doi}` : null)];
    if (uri !== null || sourceId !== null) commands.run(OpenDocument, { target: { uri, sourceId, anchor: source.anchor }, beside: true });
    else if (url) commands.run(OpenLink, { url });
    else nextUse();
  };
  /** 본문에 적을 글 */
  const written = () => (source.kind === 'excerpt' ? source.excerpt : source.url ? `[${source.title}](${source.url})` : source.fileUri ? `[[${nameOf(source.fileUri)}]]` : source.title);
  const drag = ({ dataTransfer }: DragEvent) => {
    const text = written();
    dragMarkdown(dataTransfer, citation ? citations.linkOf(citation) : source.kind === 'excerpt' ? quoteOf(text) : text);
    dataTransfer.effectAllowed = 'copy';
  };
  const insert = async () => {
    if (citation && !isOutline(model.uri)) return citations.insert(citation);
    const text = written();
    if (isOutline(model.uri)) {
      const last = readBlocks(model.uri, model.text).findLast(({ parentId }) => parentId === null);
      model.setText(applyOperations(model.uri, model.text, [{ op: 'insert', after: last?.nodeId ?? '', content: `- ${text}` }]), { origin: 'person' });
      return;
    }
    const writing = view?.writing.get();
    if (!writing) throw new AppError('invalid', '문서에 커서를 두고 다시 하세요');
    writing.insert(source.kind === 'excerpt' ? quoteOf(text) : text);
  };
  return (
    <li data-near={isNear || undefined} draggable title={isOutline(model.uri) ? undefined : '본문으로 끌어 넣을 수 있습니다'} onDragStart={drag} onMouseEnter={light} onMouseLeave={() => litEntry.set(null)}>
      {isFound ? <span title="본문에서 찾은 것"><Icon name={ICONS[source.kind]} size={13} /></span> : <Checkbox aria-label={`${source.title}: AI 근거로`} checked={source.included} onCheckedChange={(on) => void library.include([source.documentSourceId], on).catch(report)} />}
      <Pressable className="app-library-name" title={source.excerpt || source.fileUri || source.url || source.title} onClick={open}>
        <span>{source.kind === 'excerpt' ? source.excerpt.replace(/^#+\s+/gm, '') : source.title}</span>
        {source.kind === 'excerpt' && <small>{ORIGINS[source.origin]} · {source.title}</small>}
      </Pressable>
      {uses.length > 0 && <Pressable aria-label={`본문 ${uses.length}곳`} title="본문의 다음 자리로" onClick={nextUse}><Badge variant="accent">{uses.length}</Badge></Pressable>}
      <IconButton label={`${source.title} 넣기`} title="커서 자리에 넣기" onClick={() => void insert().catch(report)}><Icon name="plus" size={12} /></IconButton>
      <Menu.Root>
        <Menu.Trigger render={<IconButton label={`${source.title} 더 보기`} />}><Icon name="more" size={12} /></Menu.Trigger>
        <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
          <Menu.Item onClick={open}>원본 열기</Menu.Item>
          <Menu.Item disabled={uses.length === 0} onClick={nextUse}>본문의 자리로</Menu.Item>
          {isFound ? <Menu.Item onClick={() => void library.add(model.uri, source).catch(report)}>서재에 담기</Menu.Item> : <Menu.Item onClick={() => void library.remove(source.documentSourceId).catch(report)}>서재에서 빼기</Menu.Item>}
        </Menu.Popup></Menu.Positioner></Menu.Portal>
      </Menu.Root>
    </li>
  );
}

function AddMenu({ model, onPick }: { model: DocumentSideProps['model']; onPick: (kind: 'file' | 'web') => void }) {
  const commands = useService(ICommandService);
  const library = useService(ILibraryService);
  const sources = useService(ISourcesService);
  const notifications = useService(INotificationService);
  const upload = async () => {
    for (const { sourceId, title } of await sources.add(null)) await library.add(model.uri, { kind: 'file', sourceId, title });
  };
  return (
    <Menu.Root>
      <Menu.Trigger render={<IconButton label="자료 더하기" />}><Icon name="plus" size={14} /></Menu.Trigger>
      <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
        <Menu.Item onClick={() => onPick('file')}>작업 폴더에서</Menu.Item>
        <Menu.Item onClick={() => void upload().catch((error: unknown) => notifications.error(error))}>컴퓨터에서</Menu.Item>
        <Menu.Item onClick={() => onPick('web')}>웹 링크</Menu.Item>
        <Menu.Item onClick={() => commands.run(FindCitation)}>인용 찾기</Menu.Item>
      </Menu.Popup></Menu.Positioner></Menu.Portal>
    </Menu.Root>
  );
}

function PickFile({ model, taken, onClose }: { model: DocumentSideProps['model']; taken: readonly DocumentSource[]; onClose: () => void }) {
  const index = useService(IDocumentIndex);
  const library = useService(ILibraryService);
  const notifications = useService(INotificationService);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<readonly FoundDocument[]>([]);
  useEffect(() => {
    let left = false;
    void index.search(query).then((next) => !left && setFound(next.filter(({ uri }) => uri !== model.uri && !taken.some(({ fileUri }) => fileUri === uri)).slice(0, 12)));
    return () => { left = true; };
  }, [index, query, model, taken]);
  return (
    <div className="app-library-add" role="group" aria-label="작업 폴더에서 더하기" onKeyDown={({ key }) => key === 'Escape' && onClose()}>
      <Input size="sm" autoFocus aria-label="더할 파일" placeholder="파일 이름" value={query} onChange={(event) => setQuery(event.target.value)} />
      {found.map(({ uri, name, folder }) => <Pressable key={uri} variant="row" onClick={() => void library.add(model.uri, { kind: 'file', fileUri: uri, title: nameOf(uri) }).catch((error: unknown) => notifications.error(error))}>{name} <small>{folder}</small></Pressable>)}
      <Button size="xs" variant="ghost" onClick={onClose}>닫기</Button>
    </div>
  );
}

function AddWeb({ model, onClose }: { model: DocumentSideProps['model']; onClose: () => void }) {
  const library = useService(ILibraryService);
  const notifications = useService(INotificationService);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const isGood = /^https?:\/\/\S+\.\S+/.test(url.trim());
  return (
    <form className="app-library-add" onKeyDown={({ key }) => key === 'Escape' && onClose()} onSubmit={(event) => { event.preventDefault(); if (isGood) void library.add(model.uri, { kind: 'web', url: url.trim(), title: title.trim() || new URL(url.trim()).hostname }).then(onClose, (error: unknown) => notifications.error(error)); }}>
      <Input size="sm" autoFocus aria-label="웹 주소" placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} />
      <Input size="sm" aria-label="이름" placeholder="이름 (비우면 사이트 이름)" value={title} onChange={(event) => setTitle(event.target.value)} />
      <footer><Button size="xs" variant="ghost" onClick={onClose}>그만두기</Button><Button size="xs" type="submit" variant="primary" disabled={!isGood}>더하기</Button></footer>
    </form>
  );
}
