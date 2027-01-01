import { createCitations, parseBibtex, parseNames, parseRis, type NewCitation } from 'citation-manager';
import type { Citation } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useState } from 'react';
import { createId } from '../../../../base/common/ids';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { newCitationExtra } from '../common/citations';

export const newCitations = createCitations<Citation>({ createId: () => createId('cite'), now: Date.now, extra: newCitationExtra });
const KINDS: Readonly<Record<Citation['kind'], string>> = { article: '논문', book: '단행본', report: '보고서', web: '웹', document: '문서' };
export const kindTitle = (kind: Citation['kind']): string => KINDS[kind];
export const authorsText = ({ authors }: Pick<Citation, 'authors'>): string => authors.map(({ family, given }) => (/[가-힣]/.test(family) ? family + given : given ? `${family}, ${given}` : family)).join('; ');

/** 서지를 직접 적거나 고친다 */
export function CitationForm({ citation, submitLabel, onSubmit, onCancel }: { citation?: Citation; submitLabel: string; onSubmit: (given: NewCitation) => Promise<unknown>; onCancel: () => void }) {
  const notifications = useService(INotificationService);
  const [kind, setKind] = useState<Citation['kind']>(citation?.kind ?? 'article');
  const [values, setValues] = useState({ title: citation?.title ?? '', authors: citation ? authorsText(citation) : '', year: citation?.year?.toString() ?? '', venue: citation?.venue ?? '', pages: citation?.pages ?? '', url: citation?.doi ?? citation?.url ?? '' });
  const field = (name: keyof typeof values, label: string, autoFocus = false) => <Input size="sm" aria-label={label} placeholder={label} autoFocus={autoFocus} value={values[name]} onChange={(event) => setValues({ ...values, [name]: event.target.value })} />;
  const submit = () => {
    const year = /^\d{4}$/.test(values.year.trim()) ? Number(values.year) : null;
    const isDoi = /\b10\.\d{4,9}\//.test(values.url);
    void onSubmit({ kind, title: values.title, authors: parseNames(values.authors), year, venue: values.venue || null, pages: values.pages || null, doi: isDoi ? values.url : null, url: isDoi ? (citation?.url ?? null) : values.url || null }).catch((error: unknown) => notifications.error(error));
  };
  return (
    <form className="app-citation-form" onSubmit={(event) => { event.preventDefault(); if (values.title.trim()) submit(); }}>
      <div>
        <OptionSelect label="종류" value={kind} options={(Object.keys(KINDS) as Citation['kind'][]).map((value) => ({ value, label: KINDS[value] }))} onChange={setKind} />
        {field('title', '제목', true)}
      </div>
      <div>{field('authors', '저자 (여럿이면 ;)')}{field('year', '연도')}</div>
      <div>{field('venue', '실린 곳 · 펴낸 곳')}{field('pages', '쪽')}</div>
      {field('url', 'DOI나 주소')}
      <footer><Button size="xs" variant="ghost" onClick={onCancel}>그만두기</Button><Button type="submit" size="xs" variant="primary" disabled={values.title.trim() === ''}>{submitLabel}</Button></footer>
    </form>
  );
}

/** BibTeX나 RIS를 붙여 넣어 여럿을 한 번에 */
export function CitationImport({ onSubmit, onCancel }: { onSubmit: (given: NewCitation[]) => Promise<unknown>; onCancel: () => void }) {
  const notifications = useService(INotificationService);
  const [text, setText] = useState('');
  const found = /^TY\s{2}-/m.test(text) ? parseRis(text) : parseBibtex(text);
  return (
    <form className="app-citation-form" onSubmit={(event) => { event.preventDefault(); void onSubmit(found).catch((error: unknown) => notifications.error(error)); }}>
      <Textarea size="sm" autoFocus rows={6} aria-label="BibTeX나 RIS" placeholder={'@article{…} 이나 TY  - JOUR …'} value={text} onChange={(event) => setText(event.target.value)} />
      <footer><small>{text.trim() !== '' && (found.length > 0 ? `${found.length}개를 읽었습니다` : '읽을 수 있는 서지가 없습니다')}</small><Button size="xs" variant="ghost" onClick={onCancel}>그만두기</Button><Button type="submit" size="xs" variant="primary" disabled={found.length === 0}>가져오기</Button></footer>
    </form>
  );
}
