import './sequence.css';
import { Button } from 'design-kit/core/inputs/button';
import { Plus, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useMemo, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { gapsFor, insertAt, isLaneUsed, moveTo, reverse, topmost } from '../core/edit';
import { layoutItems, type Gap } from '../core/layout';
import { flatten, formatArrow, formatGroup } from '../core/read';
import { compareVersions, rewrite } from '../core/compare';
import type { Decision, Item, ReviewPort, Sequence, SequencePort } from '../core/types';
import { formatVersion, readVersions, sequenceOf, startVersion } from '../core/versions';
import { Canvas, type MenuTarget } from './Canvas';
import { Inspector, type History } from './Inspector';
import type { MenuEntry } from './Menu';
import type { Placing } from './Placer';

/** 맨 윗줄의 점과 +가 세로줄 이름 칸에 가리지 않을 만큼 */
const TOP = 16;

export interface SequenceEditorProps {
  port: SequencePort;
  /** 고를 수 있는 contract와 command의 이름. 여기에 없는 이름을 쓰면 표시한다 */
  names?: readonly string[];
  /** 버전을 견주고 수락·거절하는 창구. 없으면 지난 버전을 보기만 한다 */
  review?: ReviewPort;
  /** 도구 줄 오른쪽에 더할 것 */
  actions?: ReactNode;
}

const NO_NAMES: readonly string[] = [];
/** 지난 버전은 보기만 한다 */
const LOCKED: Pick<SequencePort, 'apply' | 'batch' | 'undo' | 'redo'> = { apply: () => [], batch: () => {}, undo: () => {}, redo: () => {} };

/** 시퀀스 다이어그램 그림판. 높이가 정해진 상자를 가득 채운다. */
export function SequenceEditor({ port, names = NO_NAMES, review, actions }: SequenceEditorProps) {
  const roots = useSyncExternalStore(port.subscribe, port.getRoots);
  const versions = useMemo(() => readVersions(roots), [roots]);
  /** 보고 있는 지난 버전. null이면 지금 것 */
  const [past, setPast] = useState<number | null>(null);
  const [isComparing, setComparing] = useState(true);
  const at = Math.max(0, versions.findIndex((version) => version.number === past));
  const sequence = useMemo(() => sequenceOf(versions[at], roots), [versions, at, roots]);
  const [accepted, setAccepted] = useState(() => new Set(review?.loadAccepted()));
  const comparison = useMemo(() => {
    const before = versions[at + 1]?.roots;
    return review && before ? compareVersions(before, versions[at].roots ?? roots, review.compare) : null;
  }, [review, versions, at, roots]);
  const changes = comparison?.changes ?? [];
  // 지난 버전끼리는 이미 정한 일이라 수락을 가리지 않는다
  const pending = at > 0 ? changes : changes.filter((change) => !accepted.has(change.mark));
  if (!sequence) {
    return <p className="dd-seq-problem">시퀀스 다이어그램이 아닙니다. 맨 위에 「세로줄」과 「순서」 줄이 있어야 합니다.</p>;
  }
  const history: History = {
    versions,
    at,
    canCompare: comparison !== null,
    canRestore: review !== undefined,
    pending,
    settled: changes.filter((change) => !pending.includes(change)),
    isComparing,
    onCompare: setComparing,
    onView: (index) => setPast(index === 0 ? null : versions[index].number),
    onStart: () => void port.apply(startVersion(roots)),
    onDecide: (ids, decision) => {
      if (!comparison || at > 0) return;
      const decided = comparison.decide(ids, decision ?? 'accepted');
      if (decision === 'rejected') return rewrite(port, decided.nodes);
      const chosen = new Set(decision === null && ids !== 'all' ? ids : decided.ids);
      // 지금 견주는 것만 남겨 표가 쌓이지 않게 한다
      const marks = changes.filter((change) => (chosen.has(change.id) ? decision === 'accepted' : accepted.has(change.mark))).map((change) => change.mark);
      setAccepted(new Set(marks));
      review?.saveAccepted(marks);
    },
    onRestore: () => {
      const { roots: past, number } = versions[at];
      const whole = past && review && compareVersions(past, roots, review.compare);
      if (!whole) return;
      const reason = `v${number}로 되돌림`;
      const last = versions[1].roots && compareVersions(versions[1].roots, roots, review.compare);
      port.batch(() => {
        // 지금 모습을 먼저 남긴다. 앞 버전에서 고친 것이 없으면 남길 것도 없다
        if (last && last.changes.length === 0 && versions[0].id) port.apply([{ op: 'replace', id: versions[0].id, text: formatVersion({ number: versions[0].number, reason }) }]);
        else port.apply(startVersion(roots, reason));
        rewrite(port, whole.decide('all', 'rejected').nodes);
      });
      setPast(null);
    },
    onReason: (reason) => {
      const { id, number } = versions[at];
      if (id) port.apply([{ op: 'replace', id, text: formatVersion({ number, reason }) }]);
    },
  };
  return <Editor key={versions[at].roots ? versions[at].number : 'now'} port={at > 0 ? { ...port, ...LOCKED } : port} sequence={sequence} names={names} actions={actions} history={history} />;
}

function Editor({ port, sequence, names, actions, history }: { port: SequencePort; sequence: Sequence; names: readonly string[]; actions?: ReactNode; history: History }) {
  const locked = history.at > 0;
  const [chosen, setChosen] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const marked = new Map(history.isComparing ? history.pending.flatMap((change) => (change.rowId ? [[change.rowId, change] as const] : [])) : []);
  const layout = useMemo(() => layoutItems(sequence.items, sequence.stepsId, TOP, placing?.gap), [sequence, placing?.gap]);
  const all = useMemo(() => flatten(sequence.items), [sequence]);
  // 되돌리거나 밖에서 바뀌어 사라진 줄은 고른 것에서 뺀다
  const selected = useMemo(() => chosen.filter((id) => all.some((item) => item.id === id)), [chosen, all]);

  const add = (gap: Pick<Gap, 'parentId' | 'afterId'>, text: string) => {
    const [id] = port.apply([insertAt(gap, [{ text }])]);
    if (!id) return;
    setChosen([id]);
    setEditing(id);
  };
  const addArrow = (gap: Pick<Gap, 'parentId' | 'afterId'>, from: string, to: string) => {
    setPlacing(null);
    add(gap, formatArrow({ from, to, label: '새 단계', name: '' }));
  };
  /** 이 자리에 끼운다면 어울리는 양 끝 */
  const suggest = ({ parentId, afterId }: Pick<Gap, 'parentId' | 'afterId'>): Placing => {
    const names = sequence.lanes.map((lane) => lane.name);
    const previous = all.find((item) => item.id === afterId);
    const [first = '사람', second = first] = names;
    // 앞 화살표가 닿은 곳에서 이어 간다
    const start = previous?.kind === 'arrow' ? previous.to : first;
    const end = previous?.kind === 'arrow' && previous.from !== start ? previous.from : start === first ? second : first;
    return { gap: { parentId, afterId }, from: names.indexOf(start), to: names.indexOf(end), step: 'from' };
  };
  const place = (gap: Pick<Gap, 'parentId' | 'afterId'>) => {
    if (sequence.lanes.length === 0) return;
    setEditing(null);
    setPlacing(suggest(gap));
  };
  const after = (): Pick<Gap, 'parentId' | 'afterId'> => {
    const last = selected.at(-1);
    const gap = last === undefined ? undefined : layout.gaps.find((one) => one.afterId === last);
    return gap ?? { parentId: sequence.stepsId, afterId: sequence.items.at(-1)?.id ?? null };
  };
  const remove = (ids: string[]) => port.apply(topmost(sequence.items, ids).map((id) => ({ op: 'delete', id, recursively: true })));
  const group = (ids: string[]) => {
    const tops = topmost(sequence.items, ids);
    // 처음 고른 줄의 자리에 묶음을 만들고 그 안으로 옮긴다
    if (tops.length === 0) return;
    port.batch(() => {
      const [id] = port.apply([{ op: 'insert_after', targetId: tops[0], items: [{ text: formatGroup('새 묶음') }] }]);
      port.apply([{ op: 'move', ids: tops, under: id }]);
      setChosen([id]);
      setEditing(id);
    });
  };
  const ungroup = (item: Extract<Item, { kind: 'group' }>) =>
    port.apply([
      ...(item.items.length > 0 ? [{ op: 'move', ids: item.items.map(({ id }) => id), under: item.id, inside: false } as const] : []),
      { op: 'delete', id: item.id, recursively: true },
    ]);
  const step = (direction: -1 | 1) => {
    const shown = layout.rows.map((row) => row.item.id);
    const at = shown.indexOf(selected.at(-1) ?? '');
    const next = shown[at === -1 ? (direction === 1 ? 0 : shown.length - 1) : at + direction];
    if (next) setChosen([next]);
  };
  const shiftTarget = (direction: -1 | 1, ids: string[]): Gap | undefined => {
    if (ids.length !== 1) return;
    const row = layout.rows.find(({ item }) => item.id === ids[0]);
    if (!row) return;
    const free = gapsFor(layout.gaps, sequence.items, ids);
    const top = layout.gaps.findIndex((gap) => gap.afterId === ids[0]);
    const order = (gap: Gap) => layout.gaps.indexOf(gap);
    return direction === 1 ? free.find((one) => order(one) > top) : free.findLast((one) => order(one) < top && one.y <= row.y);
  };
  const shift = (direction: -1 | 1, ids = selected) => {
    const gap = shiftTarget(direction, ids);
    if (gap) port.apply([moveTo(gap, ids)]);
  };
  const turn = (ids: string[]) => {
    const requests = reverse(sequence.items, ids);
    if (requests.length > 0) port.apply(requests);
  };
  const duplicate = (item: Item) => {
    if (item.kind === 'group') return;
    const text = item.kind === 'arrow' ? formatArrow(item) : item.label;
    const children = item.kind === 'arrow' ? item.details.map((detail) => ({ text: detail })) : [];
    port.batch(() => {
      const [id] = port.apply([{ op: 'insert_after', targetId: item.id, items: [{ text, children }] }]);
      if (!id) return;
      if (item.note) port.apply([{ op: 'set_note', id, note: item.note }]);
      setChosen([id]);
    });
  };
  const addLane = (afterId: string | null) => {
    const taken = new Set(sequence.lanes.map((lane) => lane.name));
    let name = '새 자리';
    for (let n = 2; taken.has(name); n += 1) name = `새 자리 ${n}`;
    port.apply([insertAt({ parentId: sequence.lanesId, afterId }, [{ text: name }])]);
    setEditing(`lane:${name}`);
  };
  const lastLane = () => sequence.lanes.findLast((lane) => lane.id !== null)?.id ?? null;

  const laneMenu = (name: string): MenuEntry[] => {
    const listed = sequence.lanes.filter((lane) => lane.id !== null);
    const at = listed.findIndex((lane) => lane.name === name);
    const rename: MenuEntry = { label: '이름 고치기', later: true, run: () => setEditing(`lane:${name}`) };
    if (at === -1) return [rename];
    const id = listed[at].id!;
    const move = (afterId: string | null) => () => void port.apply([moveTo({ parentId: sequence.lanesId, afterId }, [id])]);
    const used = isLaneUsed(sequence, name);
    return [
      rename,
      { label: '오른쪽에 세로줄 넣기', later: true, run: () => addLane(id) },
      'separator',
      { label: '왼쪽으로', disabled: at === 0, run: move(listed[at - 2]?.id ?? null) },
      { label: '오른쪽으로', disabled: at === listed.length - 1, run: move(listed[at + 1]?.id ?? null) },
      'separator',
      { label: used ? '지우기 (쓰는 화살표가 있음)' : '지우기', danger: true, disabled: used, run: () => void port.apply([{ op: 'delete', id, recursively: true }]) },
    ];
  };
  const itemMenu = (ids: string[]): MenuEntry[] => {
    const items = all.filter((item) => ids.includes(item.id));
    const arrows = items.filter((item) => item.kind === 'arrow');
    const flip: MenuEntry[] = arrows.length > 0 ? [{ label: '방향 뒤집기', shortcut: 'R', disabled: arrows.every(({ from, to }) => from === to), run: () => turn(ids) }] : [];
    const changed = locked ? [] : ids.flatMap((id) => marked.get(id)?.id ?? []);
    const decide = (label: string, decision: Decision): MenuEntry => ({ label, run: () => history.onDecide(changed, decision) });
    const review: MenuEntry[] = changed.length > 0 ? ['separator', decide('바뀐 것 수락', 'accepted'), decide('거절하고 전으로', 'rejected')] : [];
    const erase: MenuEntry = { label: '지우기', shortcut: 'Del', danger: true, run: () => void remove(ids) };
    const bundle: MenuEntry = { label: '묶기', later: true, run: () => group(ids) };
    if (items.length !== 1) return [...flip, bundle, ...review, 'separator', erase];

    const [item] = items;
    const own = layout.gaps.find((gap) => gap.afterId === item.id)!;
    const siblings = layout.gaps.filter((gap) => gap.parentId === own.parentId);
    const before = siblings[siblings.indexOf(own) - 1];
    const lanes = (label: string, end: 'from' | 'to'): MenuEntry[] =>
      item.kind !== 'arrow'
        ? []
        : [
            {
              label,
              choices: sequence.lanes.map(({ name }) => ({
                label: name,
                checked: item[end] === name,
                run: () => item[end] !== name && port.apply([{ op: 'replace', id: item.id, text: formatArrow({ ...item, [end]: name }) }]),
              })),
            },
          ];
    return [
      ...flip,
      ...lanes('보내는 곳', 'from'),
      ...lanes('받는 곳', 'to'),
      ...(item.kind === 'group' ? [{ label: item.off ? '다시 넣기' : '빼고 보기', run: () => void port.apply([{ op: item.off ? 'uncomplete' : 'complete', id: item.id }]) }] : []),
      { label: '이름 고치기', shortcut: 'Enter', later: true, run: () => setEditing(item.id) },
      'separator',
      { label: '위에 단계 끼우기', later: true, run: () => place(before) },
      { label: '아래에 단계 끼우기', shortcut: 'Shift+Enter', later: true, run: () => place(own) },
      { label: '아래에 메모 넣기', later: true, run: () => add(own, '메모') },
      ...(item.kind === 'group' ? [] : [{ label: '복제', shortcut: 'Ctrl+D', run: () => duplicate(item) }]),
      'separator',
      { label: '위로', shortcut: 'Alt+↑', disabled: !shiftTarget(-1, ids), run: () => shift(-1, ids) },
      { label: '아래로', shortcut: 'Alt+↓', disabled: !shiftTarget(1, ids), run: () => shift(1, ids) },
      item.kind === 'group' ? { label: '묶음 풀기', run: () => void ungroup(item) } : bundle,
      ...review,
      'separator',
      erase,
    ];
  };
  const menu = (target: MenuTarget): MenuEntry[] => {
    if (target.kind === 'lane') return laneMenu(target.name);
    if (target.kind === 'items') return itemMenu(target.ids);
    return [
      { label: '여기에 단계 끼우기', later: true, run: () => place(target.gap) },
      { label: '여기에 메모 넣기', later: true, run: () => add(target.gap, '메모') },
      { label: '세로줄 더하기', later: true, run: () => addLane(lastLane()) },
      'separator',
      { label: '되돌리기', shortcut: 'Ctrl+Z', run: port.undo },
      { label: '다시 하기', shortcut: 'Ctrl+Y', run: port.redo },
    ];
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, [role=combobox]')) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (mod && key === 'z') return run(event.shiftKey ? port.redo : port.undo);
    if (mod && key === 'y') return run(port.redo);
    // 단추에 초점이 있으면 Enter는 그 단추의 것이다
    if (event.target instanceof HTMLElement && event.target.closest('button')) return;
    if (key === 'arrowdown') return run(() => (event.altKey ? shift(1) : step(1)));
    if (key === 'arrowup') return run(() => (event.altKey ? shift(-1) : step(-1)));
    if (key === 'escape') return run(() => setChosen([]));
    if (selected.length === 0 || locked) return;
    // 한글 상태에서도 되게 글쇠 자리로 본다
    if (mod && event.code === 'KeyD') {
      const item = all.find(({ id }) => id === selected.at(-1));
      return run(() => item && duplicate(item));
    }
    if (!mod && !event.altKey && event.code === 'KeyR') return run(() => turn(selected));
    if (key === 'delete' || key === 'backspace') return run(() => remove(selected));
    if (key === 'enter') return run(() => (event.shiftKey ? place(after()) : setEditing(selected.at(-1)!)));
  };

  return (
    <div className="dd-seq" onKeyDown={onKeyDown}>
      <div className="dd-seq-toolbar" role="toolbar" aria-label="그림판">
        {locked ? (
          <>
            <strong className="dd-seq-past">v{history.versions[history.at].number}을 보는 중입니다. 고칠 수 없습니다</strong>
            <Button size="sm" onClick={() => history.onView(0)}>
              지금 버전으로
            </Button>
            {history.canRestore && (
              <Button size="sm" variant="outline" title="지금 모습을 남긴 뒤에 되돌립니다" onClick={history.onRestore}>
                <RotateCcw size={14} /> v{history.versions[history.at].number}로 되돌리기
              </Button>
            )}
          </>
        ) : (
          <>
            <Button size="sm" onClick={() => place(after())}>
              <Plus size={14} /> 단계
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => add(after(), '메모')}
            >
              <Plus size={14} /> 메모
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => addLane(lastLane())}
            >
              <Plus size={14} /> 세로줄
            </Button>
            <Button size="sm" variant="ghost" aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" onClick={port.undo}>
              <Undo2 size={14} />
            </Button>
            <Button size="sm" variant="ghost" aria-label="다시 하기" title="다시 하기 (Ctrl+Y)" onClick={port.redo}>
              <Redo2 size={14} />
            </Button>
          </>
        )}
        <span className="dd-seq-actions">{actions}</span>
      </div>
      <Canvas
        port={port}
        sequence={sequence}
        layout={layout}
        names={names}
        selected={selected}
        locked={locked}
        changes={marked}
        editing={editing}
        onSelect={setChosen}
        onEdit={setEditing}
        placing={placing}
        suggest={suggest}
        menu={menu}
        onPlace={setPlacing}
        onAddArrow={addArrow}
      />
      <Inspector
        key={selected.join()}
        port={port}
        sequence={sequence}
        names={names}
        selected={all.filter((item) => selected.includes(item.id))}
        onSelect={setChosen}
        onRemove={() => remove(selected)}
        history={history}
        onReverse={() => turn(selected)}
        onGroup={() => group(selected)}
        onUngroup={ungroup}
      />
    </div>
  );
}
