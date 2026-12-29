import type { Anchor, Piece, SourceId, Uri } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { Emitter } from '../../../../base/common/event';
import { ObservableValue } from '../../../../base/common/observable';
import type { DocumentSelection, IDocumentView } from '../../../../editor/common/documentView';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { SourceBody, SourceMark } from '../../../services/editor/browser/sourceViewModel';
import { ISourcesService } from '../common/sources';

const plain = (text: string) => text.replace(/\s+/g, '');
/** 이 조각에 걸린 표시와, 조각 안에서의 자리 */
function placeIn(piece: Piece, { anchor }: SourceMark): { start: number; end: number } | null {
  const whole = { start: 0, end: piece.text.length };
  if (anchor.kind === 'text' && piece.anchor.kind === 'text') return anchor.start < piece.anchor.end && piece.anchor.start < anchor.end ? whole : null;
  if (anchor.kind !== 'quote') return null;
  const start = piece.text.indexOf(anchor.exact);
  if (start >= 0) return { start, end: start + anchor.exact.length };
  // 여러 조각에 걸쳐 고른 것
  return piece.text.trim() !== '' && plain(anchor.exact).includes(plain(piece.text)) ? whole : null;
}
const isAt = (piece: Piece, anchor: Anchor) => placeIn(piece, { id: '', anchor, tone: 'info', shape: 'highlight', label: '' }) !== null;

class PieceView implements IDocumentView {
  private readonly laidOut = new Emitter<void>();
  readonly onDidLayout = this.laidOut.event;
  readonly writing = new ObservableValue(null);
  pieces: readonly Piece[] = [];
  constructor(readonly uri: Uri, readonly element: HTMLElement) {}

  reveal(anchor: Anchor): boolean {
    const piece = this.pieces.find((candidate) => isAt(candidate, anchor));
    const shown = piece && this.element.querySelector(`[data-piece="${CSS.escape(piece.pieceId)}"]`);
    shown?.scrollIntoView({ block: 'center' });
    return Boolean(shown);
  }
  selection(): DocumentSelection | null {
    const selected = document.getSelection();
    const text = selected?.toString().trim();
    if (!selected || !text || !this.element.contains(selected.anchorNode)) return null;
    return { text, anchor: { kind: 'quote', exact: text, prefix: '', suffix: '' } };
  }
  caret(): null {
    return null;
  }
  caretAfter(): boolean {
    return false;
  }
  focus(): void {
    this.element.focus();
  }
  find(): boolean {
    return false;
  }
}

/** 쪽이 없는 자료. 나눠 둔 글을 차례로 보인다. 사람이 보는 것과 에이전트가 읽는 것이 같다 */
export function PieceBody({ sourceId, ...props }: ComponentProps<SourceBody>) {
  return sourceId === null ? null : <Pieces sourceId={sourceId} {...props} />;
}
function Pieces({ sourceId, viewUri, model, onView }: Omit<ComponentProps<SourceBody>, 'sourceId'> & { sourceId: SourceId }) {
  const sources = useService(ISourcesService);
  const version = useObservable(sources.stateOf({ uri: null, sourceId }))?.source?.pagesRead;
  const { marks, active } = useObservable(model.marks);
  const [state, setState] = useState<{ pieces: readonly Piece[] | null; failed: boolean }>({ pieces: null, failed: false });
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<PieceView | null>(null);
  useEffect(() => {
    let left = false;
    sources.pieces(sourceId, null).then((pieces) => !left && setState({ pieces, failed: false }), () => !left && setState({ pieces: null, failed: true }));
    return () => void (left = true);
  }, [sources, sourceId, version]);
  const { pieces } = state;
  useEffect(() => {
    if (!pieces) return;
    view.current = new PieceView(viewUri, box.current!);
    view.current.pieces = pieces;
    onView(view.current);
    return () => onView(null);
  }, [viewUri, pieces, onView]);

  const shown = useMemo(() => pieces?.map((piece) => ({ piece, places: marks.flatMap((mark) => { const place = placeIn(piece, mark); return place ? [{ mark, ...place }] : []; }) })), [pieces, marks]);
  if (state.failed) return <p className="app-empty">글을 읽지 못했습니다</p>;
  if (!shown) return <div className="app-empty"><Spinner label="글 여는 중" /></div>;
  return (
    <div ref={box} className="app-pieces" tabIndex={-1}>
      {shown.map(({ piece, places }) => (
        <p key={piece.pieceId} data-piece={piece.pieceId} data-kind={piece.kind}>
          {split(piece.text, places).map(({ text, mark }, index) =>
            mark ? <mark key={index} className="app-mark" data-tone={mark.tone} data-shape={mark.shape} data-active={mark.id === active || undefined} title={mark.label} onClick={() => model.onMarkClick(mark.id)}>{text}</mark> : text,
          )}
        </p>
      ))}
    </div>
  );
}

/** 겹친 표시는 나중 것이 위다 */
function split(text: string, places: readonly { mark: SourceMark; start: number; end: number }[]): { text: string; mark: SourceMark | null }[] {
  const cuts = [...new Set([0, text.length, ...places.flatMap(({ start, end }) => [start, end])])].sort((a, b) => a - b);
  return cuts.slice(1).map((end, index) => ({ text: text.slice(cuts[index], end), mark: places.findLast((place) => place.start <= cuts[index]! && place.end >= end)?.mark ?? null }));
}
