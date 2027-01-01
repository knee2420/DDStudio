import { Pressable } from 'design-kit/core/inputs/pressable';
import type { Piece, SourceInfo } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { CorrectSourceText, ISourcesService, KeepAsScrap, type SourceKey, type SourceState } from '../common/sources';
import { SourceList } from './sourceList';
import { READ_BY, statusOf } from './sourceStatus';

const NOTHING: SourceKey = { uri: null, sourceId: null };

/** 들인 자료의 목록, 그 아래에 보고 있는 자료의 정체와 뼈대, 알아본 글. 원문과 나란히 놓고 틀린 곳을 바로잡는다 */
export function SourceCard() {
  const active = useObservable(useService(IEditorService).active);
  const state = useObservable(useService(ISourcesService).stateOf(active ?? NOTHING));
  return (
    <div className="app-source-view">
      <SourceList />
      {active && state?.source ? <Card key={state.source.sourceId} state={state} source={state.source} /> : <p className="app-empty">자료를 열면 무엇인지, 어디까지 읽었는지 여기에 나옵니다</p>}
    </div>
  );
}

function Card({ state: { card, cards }, source }: { state: SourceState; source: SourceInfo }) {
  const commands = useService(ICommandService);
  const [page, setPage] = useState(1);
  const key = { uri: source.uri, sourceId: source.uri === null ? source.sourceId : null };
  const goTo = (next: number) => {
    setPage(next);
    commands.run(OpenDocument, { target: { ...key, anchor: { kind: 'page', parts: [{ page: next, region: { x: 0, y: 0, width: 1, height: 0.02 } }] } } });
  };
  return (
    <div className="app-source-card">
      <h3>{source.title}</h3>
      <p>
        {statusOf(source)}
        {source.fetchedAt !== null && ` · 웹에서 가져옴 ${new Date(source.fetchedAt).toLocaleDateString('ko')}`}
      </p>
      {source.fetchedAt !== null && <Button size="sm" variant="outline" onClick={() => commands.run(KeepAsScrap, { sourceId: source.sourceId })}>스크랩으로 남기기</Button>}
      {card && (
        <section aria-label="자료 카드">
          <h4>{card.what || '무엇인지 아직 모름'}{card.sure !== 'sure' && <small> · 짐작</small>}</h4>
          <p>{[card.author, card.date, ...Object.entries(card.contains).map(([name, count]) => `${name} ${count}`)].filter(Boolean).join(' · ')}</p>
          {card.cautions.map((caution) => <p key={caution} className="app-notice">{caution}</p>)}
          {card.outline.length > 0 && (
            <ol>
              {card.outline.map((item, index) => (
                <li key={index} style={{ paddingLeft: `calc(${item.depth} * var(--dd-space-3))` }}>
                  <Pressable disabled={item.page === null} onClick={() => goTo(item.page!)}>{item.title}{item.made && <small> · 지은 제목</small>}<span>{item.page}</span></Pressable>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      {cards.length > 0 && (
        <section aria-label="발췌 카드">
          <h4>발췌 카드 {cards.length}</h4>
          {cards.map((excerpt) => (
            <blockquote key={excerpt.cardId}>
              {excerpt.quotes.map((quote, index) => <p key={index}>{quote}</p>)}
              <footer>{excerpt.meaning}</footer>
            </blockquote>
          ))}
        </section>
      )}
      <section aria-label="알아본 글">
        <h4>
          알아본 글
          {source.pages > 1 && (
            <label> <Input size="sm" type="number" aria-label="쪽" min={1} max={source.pages} value={page} onChange={(event) => { const next = event.currentTarget.valueAsNumber; if (next >= 1 && next <= source.pages) setPage(next); }} />/{source.pages}쪽</label>
          )}
        </h4>
        <Pieces source={source} page={page} />
      </section>
    </div>
  );
}

function Pieces({ source, page }: { source: SourceInfo; page: number }) {
  const sources = useService(ISourcesService);
  const commands = useService(ICommandService);
  const [state, setState] = useState<{ pieces: readonly Piece[]; note: string | null }>({ pieces: [], note: '읽는 중' });
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    sources.pieces(source.sourceId, page).then(
      (pieces) => !left && setState({ pieces, note: pieces.length === 0 ? '글이 없는 쪽입니다' : null }),
      (error: unknown) => !left && setState({ pieces: [], note: error instanceof Error ? error.message : '읽지 못했습니다' }),
    );
    return () => void (left = true);
    // 자료의 상태가 바뀌면 객체가 새로 온다
  }, [sources, source, page]);
  const save = (piece: Piece, value: string) => {
    setEditing(null);
    if (value.trim() && value !== piece.text) commands.run(CorrectSourceText, { fix: { sourceId: source.sourceId, kind: 'text', pieceId: piece.pieceId, value: value.trim(), page: null } });
  };
  if (state.note) return <p className="app-empty">{state.note}</p>;
  return (
    <ul className="app-piece-list">
      {state.pieces.map((piece) => (
        <li key={piece.pieceId} data-kind={piece.kind}>
          {editing === piece.pieceId ? (
            <Textarea
              size="sm"
              aria-label="글 바로잡기"
              autoFocus
              defaultValue={piece.text}
              onBlur={(event) => save(piece, event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setEditing(null);
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) save(piece, event.currentTarget.value);
              }}
            />
          ) : (
            <Pressable variant="row" title="눌러서 바로잡기" onClick={() => setEditing(piece.pieceId)}>{piece.text || '읽지 못한 자리입니다. 눌러서 직접 적으세요'}</Pressable>
          )}
          {READ_BY[piece.by] && <small>{READ_BY[piece.by]}{piece.by === 'ocr' && piece.sure > 0 && ` ${Math.round(piece.sure * 100)}%`}</small>}
        </li>
      ))}
    </ul>
  );
}
