import { formatInText } from 'citation-manager';
import type { Citation } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useEffect, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useModelText } from '../../../../editor/browser/useModelText';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { Icon } from '../../../browser/icons';
import { readCitationLinks } from '../common/citationLinks';
import { CitationStyleSetting, ICitationsService } from '../common/citations';
import { authorsText, CitationForm, kindTitle } from './citationForm';
import { useOpenCitation } from './openCitation';

const LINK = 'a[href*="#cite-"]';
const WIDTH = 340;

/** 본문의 인용을 누르면 서지가 뜬다. 여기서 모양과 쪽을 바꾸고, 서지를 고치고, 원문을 연다 */
export function CitationCardLayer({ model, view }: DocumentLayerProps) {
  const [opened, setOpened] = useState<{ nth: number; top: number; left: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { element } = view;
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.(LINK);
      if (!link || card.current?.contains(link)) return;
      event.preventDefault();
      event.stopPropagation();
      const [box, own] = [link.getBoundingClientRect(), element.getBoundingClientRect()];
      setOpened({ nth: [...element.querySelectorAll(LINK)].indexOf(link), top: box.bottom - own.top + element.scrollTop + 6, left: Math.max(8, Math.min(box.left - own.left, own.width - WIDTH - 24)) });
    };
    // 다른 인용을 누르면 이 카드가 닫히면서 그 카드가 바로 열린다
    const down = ({ target }: MouseEvent) => !card.current?.contains(target as Node) && !(target as Element).closest?.(LINK) && setOpened(null);
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setOpened(null);
    element.addEventListener('click', click, true);
    document.addEventListener('mousedown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      element.removeEventListener('click', click, true);
      document.removeEventListener('mousedown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [view]);
  const service = useService(ICitationsService);
  useObservable(service.all);
  const text = useModelText(model);
  if (!opened) return null;
  const link = readCitationLinks(text)[opened.nth];
  const citation = link && service.find(link.citationId);
  return (
    <div ref={card} className="app-citation-card" role="dialog" aria-label="인용" style={{ top: opened.top, left: opened.left, width: WIDTH }}>
      {link && citation ? <Card key={opened.nth} citation={citation} narrative={link.narrative} page={link.page} change={(options) => service.change(model.uri, opened.nth, options)} onClose={() => setOpened(null)} /> : <p>이 인용의 서지가 서재에 없습니다. 지웠거나 다른 작업 폴더에서 온 글입니다.</p>}
    </div>
  );
}

function Card({ citation, narrative, page, change, onClose }: { citation: Citation; narrative: boolean; page: string | null; change: (options: { narrative: boolean; page: string | null } | null) => Promise<void>; onClose: () => void }) {
  const service = useService(ICitationsService);
  const notifications = useService(INotificationService);
  const style = useObservable(useService(ISettingsService).observe(CitationStyleSetting));
  const open = useOpenCitation();
  const [isEditing, setIsEditing] = useState(false);
  const [at, setAt] = useState(page ?? '');
  const run = (work: Promise<void>) => void work.catch((error: unknown) => notifications.error(error));
  if (isEditing) return <CitationForm citation={citation} submitLabel="고치기" onCancel={() => setIsEditing(false)} onSubmit={async (given) => { await service.update({ ...citation, ...given } as Citation); setIsEditing(false); }} />;
  const other = formatInText(citation, style, { narrative: !narrative, page });
  return (
    <>
      <small>{kindTitle(citation.kind)}</small>
      <strong>{citation.title}</strong>
      <small>{[authorsText(citation), citation.venue, citation.year].filter(Boolean).join(' · ')}</small>
      {citation.abstract && <p>{citation.abstract}</p>}
      <form onSubmit={(event) => { event.preventDefault(); run(change({ narrative, page: at.trim() || null })); }}><Input size="sm" aria-label="쪽" placeholder="쪽" value={at} onChange={(event) => setAt(event.target.value)} /><Button size="xs" type="submit" variant="ghost" disabled={(at.trim() || null) === page}>쪽 적기</Button></form>
      <footer>
        <Button size="xs" variant="ghost" aria-label="표기 바꾸기" title={`${other}로 바꾸기`} onClick={() => run(change({ narrative: !narrative, page }))}><Icon name="refresh" size={12} /> {narrative ? '괄호로' : '문장 안에'}</Button>
        <Button size="xs" variant="ghost" onClick={() => setIsEditing(true)}>서지 고치기</Button>
        <Button size="xs" variant="ghost" aria-label="본문에서 빼기" title="본문에서 빼기" onClick={() => { run(change(null)); onClose(); }}><Icon name="trash" size={12} /></Button>
        {(citation.url || citation.doi || citation.uri || citation.sourceId) && <Button size="xs" variant="outline" onClick={() => { open(citation); onClose(); }}>원문 보기</Button>}
      </footer>
    </>
  );
}
