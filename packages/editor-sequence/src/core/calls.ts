import type { Detail } from './compare';
import { insertAt, isLaneUsed } from './edit';
import { flatten, formatCall, formatLine, oneLine, parseCall, partsOf, readLines, readSequence } from './read';
import type { Call, Item, LibraryFile, Line, NewNode, Sequence, SequenceNode, SequenceRequest } from './types';

/** 그림에 보이는 부르기 하나의 사정 */
export interface CallInfo {
  /** 찾지 못했으면 null */
  file: LibraryFile | null;
  /** 펼치면 끝없이 자기를 다시 부른다 */
  isLoop: boolean;
  /** 원문과 달라진 것. from이 여기에 적힌 것, to가 원문 */
  drift: Detail[];
  /** 원문에 나오는 세로줄 */
  lanes: string[];
  /** 펼쳤으면 원문의 단계. id는 이 그림에서 겹치지 않게 새로 붙인 것 */
  items: Item[] | null;
}

export interface Caller {
  file: LibraryFile;
  call: Call;
  isDrifted: boolean;
}

/** 다른 그림이 불러 쓰라고 「부르는 법」을 적어 둔 그림 */
export const isCallable = (file: LibraryFile): boolean => file.sequence?.uses != null;

/** 번호로 찾고, 번호가 없거나 그 파일이 사라졌으면 이름으로 찾는다. 어느 것인지 모르면 null */
export function findSource(call: Pick<Call, 'ref' | 'label'>, files: readonly LibraryFile[]): LibraryFile | null {
  const same = files.filter((file) => file.sequence && file.id === call.ref);
  const named = (list: readonly LibraryFile[]) => list.filter((file) => file.name === call.label);
  if (same.length > 0) return same.length === 1 ? same[0]! : (named(same)[0] ?? same[0]!);
  const found = named(files.filter(isCallable));
  return found.length === 1 ? found[0]! : null;
}

const valueOf = (lines: readonly Line[], field: Line['field']) => lines.filter((line) => line.field === field).map((line) => line.text).join(', ');

export function driftOf(call: Call, file: LibraryFile): Detail[] {
  const lines = file.sequence?.uses?.lines ?? [];
  const pairs: [string, string, string][] = [
    ['이름', call.label, file.name],
    ['주는 것', valueOf(call.lines, 'give'), valueOf(lines, 'give')],
    ['받는 것', valueOf(call.lines, 'take'), valueOf(lines, 'take')],
  ];
  return pairs.flatMap(([field, from, to]) => (from === to ? [] : [{ field, from, to }]));
}

/** 그림에 보이는 부르기마다의 사정. 펼친 것 안의 부르기도 담는다 */
export function readCalls(items: Item[], opened: ReadonlySet<string>, files: readonly LibraryFile[], own: string): Map<string, CallInfo> {
  const found = new Map<string, CallInfo>();
  const visit = (list: Item[], path: string[]) => {
    for (const call of callsIn(list)) {
      const file = findSource(call, files);
      const isLoop = file !== null && path.includes(file.id);
      const inside = file && !isLoop && opened.has(call.id) ? rename(file.sequence!.items, call.id) : null;
      found.set(call.id, { file, isLoop, drift: file ? driftOf(call, file) : [], lanes: file ? [...lanesIn(file, files, path)] : [], items: inside });
      if (inside) visit(inside, [...path, file!.id]);
    }
  };
  visit(items, [own]);
  return found;
}

const callsIn = (items: Item[]) => flatten(items).filter((item) => item.kind === 'call');

const rename = (items: Item[], under: string): Item[] =>
  items.map((item) => ({ ...item, id: `${under}/${item.id}`, ...(item.kind === 'group' && { items: rename(item.items, under) }) }) as Item);

function lanesIn(file: LibraryFile, files: readonly LibraryFile[], path: readonly string[]): Set<string> {
  if (path.includes(file.id)) return new Set();
  return new Set(
    flatten(file.sequence!.items).flatMap((item) => {
      if (item.kind === 'arrow') return [item.from, item.to];
      const inner = item.kind === 'call' && findSource(item, files);
      return inner ? [...lanesIn(inner, files, [...path, file.id])] : [];
    }),
  );
}

/** 펼친 원문에만 나오는 세로줄을 오른쪽에 더한다 */
export function withBorrowedLanes(sequence: Sequence, calls: ReadonlyMap<string, CallInfo>): Sequence {
  const known = new Set(sequence.lanes.map((lane) => lane.name));
  const extra = [...calls.values()].flatMap(({ items }) =>
    flatten(items ?? []).flatMap((item) => (item.kind === 'arrow' ? [item.from, item.to] : [])),
  );
  const names = [...new Set(extra)].filter((name) => !known.has(name));
  return names.length === 0 ? sequence : { ...sequence, lanes: [...sequence.lanes, ...names.map((name) => ({ id: null, name, isBorrowed: true }))] };
}

/** 화살표나 부르는 원문이 쓰는 세로줄인지 */
export const isLaneNeeded = (sequence: Sequence, name: string, calls: ReadonlyMap<string, CallInfo>): boolean =>
  isLaneUsed(sequence, name) || [...calls.values()].some(({ lanes }) => lanes.includes(name));

/** 이 그림을 부르는 곳 */
export function callersOf(own: string, files: readonly LibraryFile[]): Caller[] {
  return files.flatMap((file) =>
    callsIn(file.sequence?.items ?? []).flatMap((call) => {
      const source = file.id === own ? null : findSource(call, files);
      return source?.id === own ? [{ file, call, isDrifted: driftOf(call, source).length > 0 }] : [];
    }),
  );
}

const agreed = (file: LibraryFile) => (file.sequence?.uses?.lines ?? []).filter((line) => line.field !== 'only' && line.text !== '');

export const newCall = (file: LibraryFile): NewNode => ({
  text: formatCall({ label: file.name, ref: file.id }),
  children: agreed(file).map((line) => ({ text: formatLine(line.field, line.text) })),
});

/** 다른 원문을 부르게 하거나, 달라진 원문에 맞춘다. 「여기서만」은 그대로 둔다 */
export function pointCall(call: Call, file: LibraryFile): SequenceRequest[] {
  const lines = agreed(file);
  const of = (field: Line['field']) => lines.filter((line) => line.field === field).map((line) => line.text);
  return [
    { op: 'replace', id: call.id, text: formatCall({ label: file.name, ref: file.id }) },
    ...writeLines(call, 'take', of('take')),
    ...writeLines(call, 'give', of('give')),
  ];
}

const ORDER: Line['field'][] = ['give', 'take', 'only'];

/** 한 칸의 줄들을 이 글들로 맞춘다. 빈 글은 뺀다 */
export function writeLines({ id, lines }: { id: string; lines: readonly Line[] }, field: Line['field'], values: readonly string[]): SequenceRequest[] {
  const next = values.map(oneLine).filter(Boolean);
  const own = lines.filter((line) => line.field === field);
  const more = next.slice(own.length);
  const last = lines.findLast((line) => ORDER.indexOf(line.field) <= ORDER.indexOf(field));
  return [
    ...(more.length > 0 ? [insertAt({ parentId: id, afterId: last?.id ?? null }, more.map((text) => ({ text: formatLine(field, text) })))] : []),
    ...own.flatMap((line, i): SequenceRequest[] => {
      if (next[i] === undefined) return [{ op: 'delete', id: line.id, recursively: true }];
      return next[i] === line.text ? [] : [{ op: 'replace', id: line.id, text: formatLine(field, next[i]) }];
    }),
  ];
}

/**
 * 이름만 적힌 부르기에 원문의 번호와 주고받는 것을 채운다. 에이전트가 이름만 적은 파일을 위한 것이다.
 * 채울 것이 없으면 받은 배열을 그대로 돌려준다.
 */
export function linkCalls(roots: SequenceNode[], files: readonly LibraryFile[], newId: () => string): SequenceNode[] {
  const at = Date.now();
  let isChanged = false;
  const visit = (node: SequenceNode): SequenceNode => {
    const call = parseCall(node.text);
    const file = call && !call.ref ? findSource(call, files) : null;
    if (!file) {
      const children = node.children.map(visit);
      return children.some((child, i) => child !== node.children[i]) ? { ...node, children } : node;
    }
    isChanged = true;
    const written = new Set(readLines(node.children).map((line) => line.field));
    const missing = agreed(file).filter((line) => !written.has(line.field));
    return {
      ...node,
      text: formatCall({ label: file.name, ref: file.id }),
      children: [...missing.map((line) => ({ id: newId(), text: formatLine(line.field, line.text), children: [], createdAt: at, updatedAt: at })), ...node.children],
      updatedAt: at,
    };
  };
  const [, steps] = partsOf(roots);
  const linked = readSequence(roots) && steps ? visit(steps) : steps;
  return isChanged ? roots.map((node) => (node === steps ? linked! : node)) : roots;
}

/** 파일 하나를 서재에 넣을 모양으로 읽는다 */
export const toLibraryFile = (file: { id: string; name: string; folder: string; roots: SequenceNode[] }): LibraryFile => ({
  id: file.id,
  name: file.name,
  folder: file.folder,
  sequence: readSequence(file.roots),
});
