import './outline.css';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { parseInline, type FlattenedNode, type OutlineNode } from '../core';
import { createOutlineEditorStore, createOutlineModel } from '../session';
import { EditorProvider, useOutline } from './context';
import type { OutlineHost } from './host';
import { InlineText, type WordMarks } from './InlineText';
import type { Language } from './messages';
import { OutlineRow, type RowHandlers } from './OutlineRow';

export type OutlineDiffTone = 'added' | 'removed' | 'modified' | 'moved';

export interface OutlineDiffRow {
  id: string;
  depth: number;
  /** 변경의 이름. 요소의 data-change가 된다 */
  change: string | null;
  tone: OutlineDiffTone | null;
  /** 한쪽에만 있으면 다른 쪽은 null */
  before: OutlineNode | null;
  after: OutlineNode | null;
  /** 자리가 바뀌었으면 원래 부모의 글. 맨 위였으면 '' */
  movedFrom?: string;
}

/** 두 글을 낱말로 견준 조각. 이어 붙이면 앞의 글과 뒤의 글이 된다 */
export type CompareText = (before: string, after: string) => ReadonlyArray<{ kind: 'same' | 'added' | 'removed'; text: string }>;

export interface OutlineDiffViewProps {
  /** 나란히면 split, 하나로 합치면 unified */
  layout: 'split' | 'unified';
  rows: readonly OutlineDiffRow[];
  /** 문서 안의 제목. 그대로면 change가 null이다 */
  title?: { change: string | null; before: string; after: string };
  compareText: CompareText;
  /** 지금 보고 있는 변경 */
  current?: string | null;
  host?: OutlineHost;
  language?: Language;
  /** 변경 옆에 늘 보이는 단추 */
  action?: (change: string) => ReactNode;
  /** 단추를 놓을 폭 */
  actionWidth?: number;
}

const NO_HOST: OutlineHost = {};
const STILL: RowHandlers = { getRows: () => [], openMenu: () => undefined, startDrag: (event) => event.preventDefault(), dragOver: () => undefined, drop: () => undefined, endDrag: () => undefined };
type Side = 'before' | 'after';

/** 달라진 아웃라인을 원래 줄의 모양 그대로 보인다. 읽기만 하고, 스크롤은 감싼 상자가 한다 */
export function OutlineDiffView({ host = NO_HOST, language = 'ko', ...props }: OutlineDiffViewProps) {
  // 줄은 편집 상태를 읽어 그린다. 아무것도 고르지 않은 빈 상태를 준다
  const [{ model, store }] = useState(() => {
    const model = createOutlineModel({ version: '1.0.0', id: '', title: '', rootNodes: [], createdAt: 0, updatedAt: 0 });
    return { model, store: createOutlineEditorStore(model) };
  });
  return (
    <EditorProvider model={model} store={store} host={host} language={language}>
      <Screen {...props} />
    </EditorProvider>
  );
}

function Screen({ layout, rows, title, compareText, current = null, action, actionWidth = 30 }: Omit<OutlineDiffViewProps, 'host' | 'language'>) {
  const { t } = useOutline();
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ scroller: HTMLElement; margin: number } | null>(null);
  const dimmed = useMemo(() => ({ before: underCompleted(rows, 'before'), after: underCompleted(rows, 'after') }), [rows]);

  useLayoutEffect(() => {
    const element = list.current!;
    const scroller = scrollerOf(element);
    const measure = () => {
      const margin = element.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      setPlace((before) => (before?.scroller === scroller && Math.abs(before.margin - margin) < 1 ? before : { scroller, margin }));
    };
    measure();
    // 위에 놓인 안내나 카드의 높이가 달라지면 시작하는 자리도 달라진다
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    for (let above = element.parentElement; above && above !== scroller.parentElement; above = above.parentElement) for (const child of above.children) if (child !== element) observer.observe(child);
    return () => observer.disconnect();
  }, [title]);

  const virtual = useVirtualizer({
    count: rows.length,
    enabled: place !== null,
    getScrollElement: () => place?.scroller ?? null,
    scrollMargin: place?.margin ?? 0,
    getItemKey: (index) => `${layout}:${rows[index]!.id}:${index}`,
    estimateSize: () => 28,
    overscan: 10,
  });
  const items = virtual.getVirtualItems();
  const drawn = new Set(items.map(({ index }) => index));
  const line = useCallback((change: string | null, cells: ReadonlyArray<ReactNode>) => {
    const button = change !== null && action && <div className="dd-outline-diff-action">{action(change)}</div>;
    return layout === 'split' ? [cells[0], <div key="gutter" className="dd-outline-diff-gutter">{button}</div>, cells[1]] : [<div key="cells">{cells}</div>, <div key="gutter" className="dd-outline-diff-gutter">{button}</div>];
  }, [action, layout]);

  return (
    <div className="dd-outline dd-outline-diff" data-layout={layout} style={{ '--ol-gutter': `${action ? actionWidth : 0}px` } as CSSProperties}>
      {title && (
        <header className="dd-outline-header dd-outline-diff-line">
          {line(
            title.change,
            cellsOf(title.change === null ? null : 'modified', layout, true).map((cell, index) => <TitleCell key={index} cell={cell} title={title} compareText={compareText} isCurrent={title.change !== null && title.change === current} />),
          )}
        </header>
      )}
      <div className="dd-outline-tree" role="group" aria-label={t('outline')}>
        {rows.length === 0 && <p className="dd-outline-empty">{t('empty')}</p>}
        <div ref={list} style={{ height: virtual.getTotalSize(), position: 'relative' }}>
          {items.map(({ index, start, key }) => {
            const row = rows[index]!;
            return (
              <div key={key} data-index={index} ref={virtual.measureElement} className="dd-outline-slot dd-outline-diff-line" style={{ transform: `translateY(${start - (place?.margin ?? 0)}px)` }}>
                {line(
                  row.change,
                  cellsOf(row.tone, layout, fitsOne(row)).map((cell, at) =>
                    cell && row[cell.side] ? (
                      <RowCell key={at} row={row} cell={cell} compareText={compareText} isDimmed={dimmed[cell.side].has(index)} isCurrent={row.change !== null && row.change === current} />
                    ) : (
                      <div key={at} className="dd-outline-diff-empty" />
                    ),
                  ),
                )}
              </div>
            );
          })}
          {/* 아직 그리지 않은 줄의 변경도 찾아갈 수 있게 자리만 남긴다 */}
          {rows.map((row, index) => row.change !== null && !drawn.has(index) && <i key={index} className="dd-outline-diff-place" data-change={row.change} data-diff={row.tone ?? undefined} style={{ top: (virtual.measurementsCache[index]?.start ?? 0) - (place?.margin ?? 0) }} />)}
        </div>
      </div>
    </div>
  );
}

interface Cell {
  side: Side;
  tone: OutlineDiffTone | null;
  /** 상대편에서 사라진 글도 제자리에 함께 보인다 */
  isMerged?: boolean;
}

/** 줄 하나를 어느 쪽의 모습으로 몇 칸에 그릴지 */
function cellsOf(tone: OutlineDiffTone | null, layout: 'split' | 'unified', isOne: boolean): Array<Cell | null> {
  if (layout === 'split') {
    if (tone === 'added') return [null, { side: 'after', tone }];
    if (tone === 'removed') return [{ side: 'before', tone }, null];
    if (tone === 'modified') return [{ side: 'before', tone: 'removed' }, { side: 'after', tone: 'added' }];
    return [{ side: 'before', tone }, { side: 'after', tone }];
  }
  if (tone === 'removed') return [{ side: 'before', tone }];
  if (tone === 'added' || tone === null) return [{ side: 'after', tone }];
  return isOne ? [{ side: 'after', tone, isMerged: true }] : [{ side: 'before', tone: 'removed' }, { side: 'after', tone: tone === 'moved' ? tone : 'added' }];
}

/** 글과 노트만 달라졌으면 한 줄에 겹쳐 보인다. 종류·완료·파일이 달라졌으면 두 줄로 보인다 */
function fitsOne({ before, after }: OutlineDiffRow): boolean {
  if (!before || !after) return true;
  const look = ({ nodeType = 'bullet', isCompleted = false, file, viewMode = 'bullets' }: OutlineNode) => JSON.stringify([nodeType, isCompleted, file?.target, file?.options, viewMode]);
  return look(before) === look(after);
}

function RowCell({ row, cell: { side, tone, isMerged }, compareText, isDimmed, isCurrent }: { row: OutlineDiffRow; cell: Cell; compareText: CompareText; isDimmed: boolean; isCurrent: boolean }) {
  const { t } = useOutline();
  const node = row[side]!;
  const other = tone === null ? null : row[side === 'before' ? 'after' : 'before'];
  const words = (own: string, theirs: string | undefined) => (other ? wordMarks(own, theirs ?? '', side, compareText, isMerged) : undefined);
  const tokens = node.nodeType === 'code' ? [{ kind: 'text' as const, text: node.text, start: 0, styles: [] }] : parseInline(node.text);
  const isNoteChanged = other !== null && (other.note ?? '') !== (node.note ?? '');
  const hasNote = Boolean(node.note) || (isMerged && isNoteChanged);
  const item: FlattenedNode = { id: row.id, node, depth: row.depth, parentId: null, hasChildren: (node.children ?? []).length > 0, isFolded: false, path: [row.id], isAncestorCompleted: isDimmed };
  return (
    <div className="dd-outline-diff-cell" data-change={row.change ?? undefined} data-diff={tone ?? undefined} data-current={isCurrent || undefined}>
      <OutlineRow
        item={item}
        isSelected={false}
        isDragging={false}
        dropPosition={null}
        handlers={STILL}
        shown={{
          text: <InlineText tokens={tokens} marks={words(node.text, other?.text)} />,
          ...(hasNote && { note: <InlineText tokens={[{ kind: 'text', text: node.note ?? '', start: 0, styles: [] }]} marks={words(node.note ?? '', other?.note)} />, isNoteOpen: isNoteChanged }),
        }}
      />
      {row.movedFrom !== undefined && side === 'after' && <span className="dd-outline-diff-moved">{row.movedFrom === '' ? t('movedFromTop') : t('movedFrom', { target: row.movedFrom })}</span>}
    </div>
  );
}

function TitleCell({ cell, title, compareText, isCurrent }: { cell: Cell | null; title: NonNullable<OutlineDiffViewProps['title']>; compareText: CompareText; isCurrent: boolean }) {
  const { side, tone, isMerged } = cell!;
  const text = title[side];
  return (
    <div className="dd-outline-diff-title" data-change={title.change ?? undefined} data-diff={tone ?? undefined} data-current={isCurrent || undefined}>
      <InlineText tokens={[{ kind: 'text', text, start: 0, styles: [] }]} marks={tone === null ? undefined : wordMarks(text, title[side === 'before' ? 'after' : 'before'], side, compareText, isMerged)} />
    </div>
  );
}

function wordMarks(own: string, theirs: string, side: Side, compareText: CompareText, isMerged = false): WordMarks {
  const marks: WordMarks = { name: side === 'before' ? 'del' : 'ins', words: [], gone: [] };
  if (own === theirs) return marks;
  let at = 0;
  for (const { kind, text } of side === 'before' ? compareText(own, theirs) : compareText(theirs, own)) {
    const isOwn = kind === 'same' || (kind === 'removed') === (side === 'before');
    if (!isOwn) {
      if (isMerged) marks.gone.push({ at, text });
      continue;
    }
    if (kind !== 'same') marks.words.push({ from: at, to: at + text.length });
    at += text.length;
  }
  return marks;
}

/** 끝낸 할 일의 아래에 있어 흐리게 보이는 줄 */
function underCompleted(rows: readonly OutlineDiffRow[], side: Side): ReadonlySet<number> {
  const found = new Set<number>();
  let under = Infinity;
  rows.forEach((row, index) => {
    const node = row[side];
    if (!node) return;
    if (row.depth > under) found.add(index);
    else under = node.isCompleted && node.nodeType !== 'choice' ? row.depth : Infinity;
  });
  return found;
}

function scrollerOf(element: HTMLElement): HTMLElement {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
  return document.documentElement;
}
