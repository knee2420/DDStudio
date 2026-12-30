import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useMemo, useState } from 'react';
import type { QuoteFound, QuoteMarker, RendererTarget, RenderSource } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import '../dev.css';

const FILLER = '이 자료는 시험을 위해 지어낸 것입니다. 너비를 바꾸거나 글자를 키우면 줄이 바뀌고, 표시는 같은 문장을 다시 찾아갑니다. '.repeat(3);
const HTML = `<!doctype html><html lang="ko"><head><title>버스 요금</title><meta http-equiv="refresh" content="0;url=https://example.com/away"></head><body onload="document.title='뚫림'">
<h1>버스 요금, 이렇게 바뀐다</h1><p>시는 내년 3월부터 <b>버스 요금</b>을 1,500원으로 올린다고 밝혔다. ${FILLER}</p>
<img src="https://example.com/bus.png" alt="버스 사진" onerror="parent.document.title='뚫림'"><p>${FILLER}</p>
<table><tr><th>구분</th><th>지금</th><th>바뀐 뒤</th></tr><tr><td>어른</td><td>1,300원</td><td>1,500원</td></tr></table>
<p>${FILLER}</p><p>청소년 요금은 그대로 두기로 했다. <a href="/articles/2">이어지는 기사</a></p><p>${FILLER}</p>
<script>parent.document.title = '뚫림'</script></body></html>`;

const SOURCE: RenderSource = { id: 'web', name: '버스 요금.html', url: 'https://news.example/articles/1', bytes: new TextEncoder().encode(HTML) };
const QUOTES: (QuoteMarker & { say: string })[] = [
  { id: 'fare', kind: 'evidence', label: '근거 1', say: '요금은 1,500원이 된다', quote: '시는 내년 3월부터 버스 요금을 1,500원으로 올린다고 밝혔다.' },
  { id: 'youth', kind: 'evidence', label: '근거 2', tone: 'info', shape: 'underline', say: '청소년은 그대로다', quote: '청소년 요금은 그대로 두기로 했다.' },
  { id: 'wrong', kind: 'warning', label: '근거 3', say: '4월부터 오른다 (잘못 옮긴 인용)', quote: '시는 내년 4월부터 버스 요금을 1,800원으로 올린다고 밝혔다.' },
];
const FOUND: Record<QuoteFound, string> = { exact: '원문에 그대로 있음', close: '비슷한 문장만 있음', none: '원문에 없음' };

function WebPage({ log }: { log: (message: string) => void }) {
  const [active, setActive] = useState<string | null>(null);
  const [target, setTarget] = useState<RendererTarget | null>(null);
  const [found, setFound] = useState<Readonly<Record<string, QuoteFound>>>({});
  const quotes = useMemo(() => QUOTES.map(({ say: _, ...marker }) => marker), []);
  return (
    <div className="renderer-split">
      <div className="renderer-paper">
        {QUOTES.map(({ id, say, quote }) => (
          <section key={id} data-active={active === id} data-testid={id}>
            <p>{say}</p>
            <blockquote>{quote}</blockquote>
            <p>{found[id] ? FOUND[found[id]] : '찾는 중'}</p>
            <Button size="sm" variant="outline" disabled={found[id] !== 'exact'} onClick={() => (setActive(id), setTarget({ page: 1, quote }))}>원문에서 보기</Button>
          </section>
        ))}
      </div>
      <div className="renderer-demo">
        <RendererView
          providers={DEFAULT_PROVIDERS}
          source={SOURCE}
          quotes={quotes}
          onQuotesFound={setFound}
          activeMarker={active}
          target={target}
          onMarkerClick={(marker) => (setActive(marker.group ?? marker.id), log(`표시 누름: ${marker.label}`))}
          onOpenLink={(url) => log(`링크: ${url}`)}
          onCite={({ quote }) => log(`인용: ${quote}`)}
        />
      </div>
    </div>
  );
}

export default {
  group: '도구',
  order: 7,
  title: '웹 페이지',
  badge: '인용문으로 짚기',
  exportPath: 'renderer/react',
  description: '담아 둔 웹 페이지를 스크립트 없이 보여 주고, 근거로 든 문장을 원문에서 찾아 짚습니다. 너비와 글자 크기가 바뀌어도 같은 문장을 따라갑니다. 원문에 없는 인용은 표시하지 않고 알립니다.',
  spec: [
    { name: 'quotes', type: 'QuoteMarker[]', description: '문장으로 자리를 찾는 표시' },
    { name: 'onQuotesFound', type: "(found: Record<id, 'exact' | 'close' | 'none'>) => void", description: '원문에서 찾은 결과. 근거가 진짜 있는지 가릴 때 쓴다' },
    { name: 'target.quote', type: 'string', description: '이 문장이 있는 곳으로 옮긴다' },
    { name: 'onOpenLink', type: '(url) => void', description: '링크를 눌렀을 때. 보기 안에서는 옮겨 가지 않는다' },
  ],
  render: (log) => <WebPage log={log} />,
} satisfies BookPage;
