import type { Citation } from 'contracts';
import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { citationLink, citationStyles, createCitations, formatInText, parseNames, readCitationLinks, restyle, writeReferences } from '../../src/index';

const { create } = createCitations({ createId: () => crypto.randomUUID(), now: Date.now });
const KNOWN: Citation[] = [
  create({ kind: 'article', title: 'Museum visitors in motion', authors: parseNames('Smith, John; Lee, Ann'), year: 2015, venue: 'Tourism', volume: '4', issue: '2', pages: '10-20' }),
  create({ kind: 'book', title: '미술관의 하루', authors: parseNames('배재훈'), year: 2020, venue: '망고출판' }),
];
const byId = new Map(KNOWN.map((citation) => [citation.citationId, citation]));

/** 인용을 넣고 양식을 바꿔 본다 */
function Playground() {
  const [text, setText] = useState('# 관람객\n\n관람객이 늘었다.\n');
  const [style, setStyle] = useState('apa');
  return (
    <div className="db-pane">
      <div className="db-row">{KNOWN.map((citation) => <Button key={citation.citationId} size="sm" variant="outline" onClick={() => setText(restyle(text.replace(/(\n\n## 참고문헌|\n?$)/, ` ${citationLink(citation, style)}$1`), byId, style))}>{formatInText(citation, 'apa')} 넣기</Button>)}</div>
      <div className="db-row">
        {citationStyles.map(({ id, title }) => <Button key={id} size="sm" variant={id === style ? 'primary' : 'ghost'} onClick={() => { setStyle(id); setText(restyle(text, byId, id)); }}>{title}</Button>)}
        <Button size="sm" variant="outline" onClick={() => setText(writeReferences(text, byId, style))}>참고문헌 넣기</Button>
      </div>
      <pre data-testid="document" style={{ whiteSpace: 'pre-wrap' }}>{text}</pre>
      <p data-testid="labels">{readCitationLinks(text).map(({ label }) => label).join(' ')}</p>
    </div>
  );
}
export default {
  group: '써 보기', order: 1, title: '인용과 참고문헌', badge: 'live', exportPath: 'citation-manager',
  description: '인용을 넣고 양식을 바꾸면 본문과 참고문헌이 함께 바뀝니다.',
  render: () => <Playground />,
} satisfies BookPage;
