import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Contribution, DocumentEditor } from '../common/DocumentEditor';
import type { CompareWords } from '../common/shownDiff';
import { tiptapExtension } from '../common/tiptapExtension';
import { diffDecorations, diffStateOf, showDiff, type DiffGap } from './diffDecorations';
import type { DiffPane } from '../common/shownDiff';
import { EditorView } from './EditorView';
import './documentDiffView.css';

export interface DocumentDiffViewProps {
  /** 하나면 통합, 둘이면 나란히. 둘이면 rows의 같은 차례끼리 높이를 맞춘다 */
  panes: readonly DiffPane[];
  /** 켤 기능. 처음 한 번만 읽는다 */
  extensions: readonly Contribution[];
  /** 고친 글의 낱말을 견주는 법. 처음 한 번만 읽는다 */
  compareWords: CompareWords;
  /** 지금 보고 있는 변경 */
  current?: string | null;
  /** 본문 위에 놓을 것 (문서 속성). panes와 같은 차례 */
  above?: readonly ReactNode[];
  /** 변경 옆에 늘 보이는 단추 */
  action?: (change: string) => ReactNode;
  /** 편집기 화면에 자리가 없는 변경. 바뀔 때마다 알린다 */
  onMissing?: (changes: readonly string[]) => void;
  /** 화면 하나의 틀에 붙일 이름. 앱이 문서를 띄우는 틀을 그대로 쓴다 */
  paneClassName?: string;
}

interface Actions {
  width: number;
  places: ReadonlyArray<{ change: string; top: number }>;
}
const NO_ACTIONS: Actions = { width: 0, places: [] };

/** 달라진 문서를 원래 편집기의 모양 그대로 보인다. 읽기만 한다 */
export function DocumentDiffView({ panes, extensions, compareWords, current = null, above = [], action, onMissing, paneClassName }: DocumentDiffViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const [withDiff] = useState((): Contribution[] => [...extensions, { name: 'documentDiff', extensions: [tiptapExtension(diffDecorations(extensions, compareWords))] }]);
  const [editors, setEditors] = useState<ReadonlyMap<string, DocumentEditor>>(new Map());
  const [actions, setActions] = useState(NO_ACTIONS);
  const names = useMemo(() => panes.map((_, index) => `${panes.length}:${index}`), [panes.length]);
  const missing = useRef(onMissing);
  missing.current = onMissing;

  const ready = names.every((name) => editors.has(name));
  useLayoutEffect(() => {
    if (!ready) return;
    const open = names.map((name) => editors.get(name)!);
    open.forEach((editor, index) => {
      const pane = panes[index]!;
      if (diffStateOf(editor).pane === pane) return;
      // 화면을 새로 열지 않아야 보던 자리에 그대로 있다
      if ((diffStateOf(editor).pane?.markdown ?? pane.markdown) !== pane.markdown) editor.commands.updateMarkdown(pane.markdown);
      showDiff(editor, { pane });
    });
    missing.current?.([...new Set(open.flatMap((editor) => diffStateOf(editor).found.missing))]);

    // 그림이나 글꼴이 늦게 오면 높이가 달라진다. 맞추다가 같은 모습으로 되돌아오면 멈춘다
    const tried = new Set<string>();
    let width = 0;
    let frame = 0;
    const measure = () => {
      const now = root.current!.clientWidth;
      if (now !== width) tried.clear();
      width = now;
      if (open.length === 2) {
        const gaps = levelGaps(open as [DocumentEditor, DocumentEditor], panes);
        const shape = JSON.stringify(gaps.map((side) => [...side]));
        if (!tried.has(shape)) {
          tried.add(shape);
          open.forEach((editor, index) => !isSame(diffStateOf(editor).gaps, gaps[index]!) && showDiff(editor, { gaps: gaps[index]! }));
        }
      }
      setActions((before) => {
        const next = placeActions(root.current!, gutter.current!);
        return JSON.stringify(next) === JSON.stringify(before) ? before : next;
      });
    };
    measure();
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(later);
    root.current!.querySelectorAll('.dd-diff-pane, .dd-diff-pane > *').forEach((element) => observer.observe(element));
    // 단추의 크기도 화면마다 다르다
    observer.observe(gutter.current!);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [ready, names, editors, panes]);

  useEffect(() => {
    if (ready) names.forEach((name) => showDiff(editors.get(name)!, { current }));
  }, [ready, names, editors, panes, current]);

  const opened = (name: string) => (editor: DocumentEditor) => setEditors((before) => (before.get(name) === editor ? before : new Map(before).set(name, editor)));
  const changes = action ? actions.places : [];
  return (
    <div ref={root} className="dd-diff" data-panes={panes.length}>
      {panes.map((pane, index) => (
        <div key={names[index]} className={`dd-diff-pane${paneClassName ? ` ${paneClassName}` : ''}`} style={{ order: index * 2 }}>
          {above[index]}
          <EditorView markdown={pane.markdown} extensions={withDiff} editable={false} onReady={opened(names[index]!)} />
        </div>
      ))}
      <div ref={gutter} className="dd-diff-gutter" style={{ order: 1, width: action ? actions.width : 0 }}>
        {changes.map(({ change, top }) => (
          <div key={change} className="dd-diff-action" data-for={change} style={{ top }}>
            {action!(change)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 두 화면의 짝이 되는 블록이 같은 높이에서 시작하게, 먼저 끝난 쪽에 놓을 빈 자리 */
function levelGaps(editors: readonly [DocumentEditor, DocumentEditor], panes: readonly DiffPane[]): [Map<number, DiffGap>, Map<number, DiffGap>] {
  const read = (index: 0 | 1): Side => {
    const editor = editors[index];
    const { found, gaps } = diffStateOf(editor);
    const applied = [...gaps];
    const body = editor.view.dom.firstElementChild ?? editor.view.dom;
    const end = editor.state.doc.content.size - 1;
    // 이미 놓은 빈 자리를 빼고 센다
    const before = (at: number) => applied.reduce((sum, [place, { height }]) => (place <= at ? sum + height : sum), 0);
    const topAt = (row: number): number | null => {
      const at = found.anchors[row];
      const dom = at === null || at === undefined ? null : editor.view.nodeDOM(at);
      if (!(dom instanceof HTMLElement) || dom.getClientRects().length === 0) return null;
      return dom.getBoundingClientRect().top - before(at!);
    };
    return { topAt, end, bottom: body.getBoundingClientRect().bottom - before(end), anchors: found.anchors, rows: panes[index]!.rows };
  };
  const sides = [read(0), read(1)] as const;
  const added: [number, number] = [0, 0];
  const gaps: [Map<number, DiffGap>, Map<number, DiffGap>] = [new Map(), new Map()];
  let from = 0;
  const level = (row: number, tops: readonly [number, number], places: readonly [number, number]) => {
    const difference = tops[0] + added[0] - (tops[1] + added[1]);
    const lower = difference > 0 ? 1 : 0;
    const height = Math.round(Math.abs(difference));
    if (height >= 1) {
      gaps[lower].set(places[lower], { height, isEmpty: sides[lower].rows.slice(from, row).includes(null) });
      added[lower] += height;
    }
    from = row;
  };
  const count = Math.max(sides[0].rows.length, sides[1].rows.length);
  for (let row = 0; row < count; row += 1) {
    const [left, right] = [sides[0].topAt(row), sides[1].topAt(row)];
    if (left !== null && right !== null) level(row, [left, right], [sides[0].anchors[row]!, sides[1].anchors[row]!]);
  }
  level(count, [sides[0].bottom, sides[1].bottom], [sides[0].end, sides[1].end]);
  return gaps;
}
interface Side {
  topAt: (row: number) => number | null;
  end: number;
  bottom: number;
  anchors: ReadonlyArray<number | null>;
  rows: DiffPane['rows'];
}

const isSame = (a: ReadonlyMap<number, DiffGap>, b: ReadonlyMap<number, DiffGap>) => a.size === b.size && [...a].every(([at, { height, isEmpty }]) => b.get(at)?.height === height && b.get(at)?.isEmpty === isEmpty);

/** 변경마다 단추를 놓을 높이. 옮긴 것은 옮겨 간 자리에, 가까운 것끼리는 겹치지 않게 아래로 민다 */
function placeActions(root: HTMLElement, gutter: HTMLElement): Actions {
  const start = root.getBoundingClientRect().top;
  const tops = new Map<string, { top: number; isOld: boolean }>();
  const panes = root.querySelectorAll('.dd-diff-pane');
  panes.forEach((pane, index) =>
    pane.querySelectorAll<HTMLElement>('[data-change]').forEach((element) => {
      if (element.getClientRects().length === 0) return;
      const change = element.dataset.change!;
      const top = Math.round(element.getBoundingClientRect().top - start);
      const isOld = element.dataset.diff === 'removed' || (panes.length === 2 && index === 0);
      const known = tops.get(change);
      if (!known || (known.isOld && !isOld && element.dataset.diff === 'moved') || (known.isOld === isOld && top < known.top)) tops.set(change, { top, isOld });
    }),
  );
  const shown = [...gutter.children] as HTMLElement[];
  const step = Math.max(26, ...shown.map((element) => element.offsetHeight + 2));
  let next = 0;
  const places = [...tops].sort(([, a], [, b]) => a.top - b.top).map(([change, { top }]) => {
    const at = Math.max(top, next);
    next = at + step;
    return { change, top: at };
  });
  return { width: Math.max(30, ...shown.map((element) => element.offsetWidth + 4)), places };
}
