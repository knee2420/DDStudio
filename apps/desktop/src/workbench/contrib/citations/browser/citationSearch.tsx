import { formatInText, type NewCitation } from 'citation-manager';
import type { Citation } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Tabs } from 'design-kit/core/layout/tabs';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle, INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { Icon } from '../../../browser/icons';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ILibraryService } from '../../library/common/library';
import { CitationStyleSetting, ICitationsService } from '../common/citations';
import { authorsText, CitationForm, CitationImport, kindTitle, newCitations } from './citationForm';
import { useOpenCitation } from './openCitation';

/** null이면 닫힘. 아니면 처음에 넣어 둘 말 */
export const citationSearch = new ObservableValue<string | null>(null);

const TABS = { all: '전체', found: '발견', mine: '내 서재' } as const;
const SORTS = { match: '맞는 차례', year: '최근 연도', cited: '인용 많은 차례' } as const;
const NEXT = { match: 'year', year: 'cited', cited: 'match' } as const;
const WAIT_MS = 450;

export function CitationSearch() {
  const query = useObservable(citationSearch);
  return (
    <Dialog.Root open={query !== null} onOpenChange={(open) => !open && citationSearch.set(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup className="app-citation-search">
            <Dialog.Title>인용 찾기</Dialog.Title>
            {query !== null && <Search initial={query} />}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Found = { query: string; citations: readonly Citation[]; problem: string | null } | null;
/** 치다 멈추면 묻는다. 새로 묻으면 앞의 것은 그만둔다 */
function useScholar(query: string, openAccessOnly: boolean, isOn: boolean): { found: Found; isAsking: boolean } {
  const citations = useService(ICitationsService);
  const [found, setFound] = useState<Found>(null);
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    if (!isOn || query.length < 2) {
      setFound(null);
      setIsAsking(false);
      return;
    }
    const controller = new AbortController();
    setIsAsking(true);
    const timer = setTimeout(() => {
      void citations.search(query, { openAccessOnly, signal: controller.signal }).then(
        ({ citations: list, failed }) => ({ query, citations: list, problem: failed.length > 0 ? `${failed.map(({ provider }) => provider).join(', ')}는 답하지 않았습니다` : null }),
        (error: unknown) => ({ query, citations: [], problem: errorTitle(error) }),
      ).then((next) => {
        if (controller.signal.aborted) return;
        setFound(next);
        setIsAsking(false);
      });
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [citations, query, openAccessOnly, isOn]);
  return { found, isAsking };
}

function Search({ initial }: { initial: string }) {
  const service = useService(ICitationsService);
  const notifications = useService(INotificationService);
  const saved = useObservable(service.all);
  const [text, setText] = useState(initial);
  const [tab, setTab] = useState<keyof typeof TABS>('all');
  const [sort, setSort] = useState<keyof typeof SORTS>('match');
  const [openOnly, setOpenOnly] = useState(false);
  const [adding, setAdding] = useState<'form' | 'import' | null>(null);
  const query = text.trim();
  const { found, isAsking } = useScholar(query, openOnly, tab !== 'mine');

  const shown = useMemo(() => {
    const wanted = query.toLowerCase();
    const mine = tab === 'found' ? [] : saved.filter((citation) => (!openOnly || citation.openAccess) && (wanted === '' || `${citation.title} ${authorsText(citation)} ${citation.venue ?? ''} ${citation.abstract}`.toLowerCase().includes(wanted)));
    const known = new Set(saved.map(({ doi, title }) => doi ?? title));
    const others = tab === 'mine' ? [] : (found?.citations ?? []).filter(({ doi, title }) => tab === 'found' || !known.has(doi ?? title));
    const all = [...mine, ...others];
    if (sort === 'year') return all.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    if (sort === 'cited') return all.sort((a, b) => (b.citedBy ?? 0) - (a.citedBy ?? 0));
    return all;
  }, [saved, found, query, tab, sort, openOnly]);

  const add = async (given: readonly NewCitation[]) => {
    for (const each of given) await service.save(newCitations.create(each));
    notifications.info(given.length === 1 ? `「${given[0]!.title}」을 서재에 넣었습니다` : `${given.length}개를 서재에 넣었습니다`);
    setAdding(null);
    setText('');
    setTab('mine');
  };
  return (
    <>
      <Input type="search" autoFocus aria-label="인용 찾기" placeholder="제목, 저자, 주제" value={text} onChange={(event) => setText(event.target.value)} />
      <div className="app-citation-bar">
        <Tabs value={tab} onValueChange={(next: keyof typeof TABS) => setTab(next)}>
          <Tabs.List variant="plain" size="sm" aria-label="찾을 곳">{Object.entries(TABS).map(([id, title]) => <Tabs.Tab key={id} value={id}>{title}</Tabs.Tab>)}</Tabs.List>
        </Tabs>
        <Button size="xs" variant="ghost" title="차례 바꾸기" onClick={() => setSort(NEXT[sort])}>{SORTS[sort]}</Button>
        <Button size="xs" variant={openOnly ? 'subtle' : 'ghost'} aria-pressed={openOnly} title="무료로 볼 수 있는 것만" onClick={() => setOpenOnly(!openOnly)}>오픈 액세스</Button>
      </div>
      <div className="app-citation-list" aria-busy={isAsking}>
        {shown.map((citation) => <CitationRow key={citation.citationId} citation={citation} />)}
        {isAsking && <p role="status"><Spinner size="sm" label="찾는 중" /> OpenAlex와 Crossref에서 찾는 중</p>}
        {found?.problem && <p role="alert">{found.problem}</p>}
        {shown.length === 0 && !isAsking && !found?.problem && <p className="app-empty">{query === '' ? (tab === 'mine' ? '아직 모아 둔 서지가 없습니다' : '찾을 말을 적으세요. 적은 말만 OpenAlex와 Crossref로 나갑니다') : '맞는 자료가 없습니다'}</p>}
      </div>
      {adding === 'form' && <CitationForm submitLabel="서재에 넣기" onCancel={() => setAdding(null)} onSubmit={(given) => add([{ ...given, origin: 'manual' }])} />}
      {adding === 'import' && <CitationImport onCancel={() => setAdding(null)} onSubmit={add} />}
      {adding === null && <footer className="app-citation-add"><Button size="xs" variant="ghost" onClick={() => setAdding('form')}><Icon name="plus" size={12} /> 직접 적어 넣기</Button><Button size="xs" variant="ghost" onClick={() => setAdding('import')}>BibTeX · RIS 가져오기</Button></footer>}
    </>
  );
}

function CitationRow({ citation }: { citation: Citation }) {
  const service = useService(ICitationsService);
  const library = useService(ILibraryService);
  const editors = useService(IEditorService);
  const notifications = useService(INotificationService);
  const style = useObservable(useService(ISettingsService).observe(CitationStyleSetting));
  const open = useOpenCitation();
  const isSaved = useObservable(service.all).some(({ citationId, doi }) => citationId === citation.citationId || (doi !== null && doi === citation.doi));
  const report = (error: unknown) => notifications.error(error);
  const insert = async () => {
    await service.insert(citation);
    citationSearch.set(null);
  };
  const save = async () => {
    if (isSaved) return service.remove(service.all.get().find(({ citationId, doi }) => citationId === citation.citationId || (doi !== null && doi === citation.doi))!.citationId);
    const kept = await service.save(citation);
    const uri = editors.active.get()?.uri;
    if (uri) await library.add(uri, { kind: 'citation', title: kept.title, excerpt: kept.abstract.slice(0, 280), citationId: kept.citationId, url: kept.url });
  };
  return (
    <article>
      <header><small>{kindTitle(citation.kind)}</small>{citation.citedBy !== null && citation.citedBy > 0 && <Badge>인용 {citation.citedBy}</Badge>}{citation.openAccess && <Badge>오픈 액세스</Badge>}</header>
      <strong>{citation.title}</strong>
      <small>{[authorsText(citation), citation.venue, citation.year].filter(Boolean).join(' · ')}</small>
      {citation.abstract && <p>{citation.abstract}</p>}
      <footer>
        <Button size="xs" variant="primary" title={`본문에 ${formatInText(citation, style)} 넣기`} onClick={() => void insert().catch(report)}><Icon name="quote" size={12} /> 인용</Button>
        <Button size="xs" variant="outline" aria-pressed={isSaved} onClick={() => void save().catch(report)}>{isSaved ? '저장됨' : '저장'}</Button>
        {(citation.url || citation.doi || citation.uri || citation.sourceId) && <Button size="xs" variant="ghost" onClick={() => open(citation)}>원문 열기</Button>}
      </footer>
    </article>
  );
}
