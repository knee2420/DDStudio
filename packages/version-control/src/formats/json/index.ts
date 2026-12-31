import type { FormatHandler } from '../../contract/format';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { isJsonPath, readJson } from '../../lib/jsonText';
import { insertByNeighbor } from '../../lib/order';

export interface JsonRow {
  change: string;
  path: Array<string | number>;
  /** 없던 값이면 빠져 있다 */
  before?: { value: unknown };
  after?: { value: unknown };
}

export interface JsonBody {
  type: 'json';
  rows: JsonRow[];
}

type Json = { [key: string]: unknown };
type Diff =
  | { type: 'same'; value: unknown }
  | { type: 'change'; id: string; before?: { value: unknown }; after?: { value: unknown } }
  | { type: 'object'; entries: Array<[string, Diff]> }
  | { type: 'array'; items: Diff[] };

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const stable = (value: unknown): string => JSON.stringify(value, (_, inner) => (isObject(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner)) ?? 'undefined';

/** 배열의 항목을 가리키는 이름. 항목마다 다른 id가 있으면 그것으로, 없으면 내용으로 잇는다 */
function namesOf(before: unknown[], after: unknown[]): (item: unknown) => string {
  for (const field of ['id', 'key', 'name']) {
    const unique = (items: unknown[]) => items.every(isObject) && items.every((item) => ['string', 'number'].includes(typeof (item as Json)[field])) && new Set(items.map((item) => (item as Json)[field])).size === items.length;
    if (unique(before) && unique(after)) return (item) => String((item as Json)[field]);
  }
  return stable;
}

function reviewJson(before: unknown, after: unknown, tools: DiffTools) {
  const rows: JsonRow[] = [];
  const changes: ReviewChange[] = [];
  /** 값이 놓인 자리. 앞의 글과 뒤의 글에서 배열의 차례가 다를 수 있다 */
  const places: Array<Pick<SourceLine, 'change' | 'side'> & Pick<JsonRow, 'path'>> = [];
  const change = (path: JsonRow['path'], was: JsonRow['path'], from?: { value: unknown }, to?: { value: unknown }): Diff => {
    const id = `value:${changes.length}`;
    const label = path.reduce<string>((text, part) => (typeof part === 'number' ? `${text}[${part}]` : text ? `${text}.${part}` : part), '');
    changes.push({ id, kind: !from ? 'added' : !to ? 'removed' : 'modified', target: 'value', label, requires: [] });
    places.push(to ? { change: id, side: 'after', path } : { change: id, side: 'before', path: was });
    rows.push({ change: id, path, ...(from && { before: from }), ...(to && { after: to }) });
    return { type: 'change', id, ...(from && { before: from }), ...(to && { after: to }) };
  };

  const compare = (from: unknown, to: unknown, path: JsonRow['path'], was: JsonRow['path']): Diff => {
    if (stable(from) === stable(to)) return { type: 'same', value: to };
    if (isObject(from) && isObject(to)) {
      const gone = new Set(Object.keys(from).filter((key) => !Object.hasOwn(to, key)));
      const keys = insertByNeighbor(Object.keys(to), Object.keys(from), gone);
      return {
        type: 'object',
        entries: keys.map((key) => {
          const [at, old] = [[...path, key], [...was, key]];
          if (gone.has(key)) return [key, change(at, old, { value: from[key] })];
          return [key, Object.hasOwn(from, key) ? compare(from[key], to[key], at, old) : change(at, old, undefined, { value: to[key] })];
        }),
      };
    }
    if (Array.isArray(from) && Array.isArray(to)) {
      const name = namesOf(from, to);
      const items: Diff[] = [];
      let [i, j] = [0, 0];
      for (const [nextI, nextJ] of [...tools.align(from.map(name), to.map(name)), [from.length, to.length] as const]) {
        // 같은 자리에서 바뀐 것은 고친 것으로 본다
        for (; i < nextI && j < nextJ && name === stable; i += 1, j += 1) items.push(compare(from[i], to[j], [...path, j], [...was, i]));
        for (; i < nextI; i += 1) items.push(change([...path, i], [...was, i], { value: from[i] }));
        for (; j < nextJ; j += 1) items.push(change([...path, j], [...was, j], undefined, { value: to[j] }));
        if (nextI < from.length) items.push(compare(from[nextI], to[nextJ], [...path, nextJ], [...was, nextI]));
        [i, j] = [nextI + 1, nextJ + 1];
      }
      return { type: 'array', items };
    }
    return change(path, was, { value: from }, { value: to });
  };
  const root = compare(before, after, [], []);

  /** 없어져야 할 자리면 undefined */
  const build = (diff: Diff, rejected: ReadonlySet<string>): { value: unknown } | undefined => {
    if (diff.type === 'same') return diff;
    if (diff.type === 'change') return rejected.has(diff.id) ? diff.before : diff.after;
    if (diff.type === 'array') return { value: diff.items.flatMap((item) => build(item, rejected) ?? []).map((item) => (item as { value: unknown }).value) };
    return { value: Object.fromEntries(diff.entries.flatMap(([key, entry]) => {
      const built = build(entry, rejected);
      return built ? [[key, built.value]] : [];
    })) };
  };
  const body: JsonBody = { type: 'json', rows };
  return { body, changes, places, shown: rows.map((row) => row.change), compose: (rejected: ReadonlySet<string>) => build(root, rejected)!.value };
}

/** 설정 같은 JSON. 값마다 정한다. 손으로 줄을 맞춘 것은 모양을 지키려고 글에 맡긴다 */
export const jsonFormat: FormatHandler<JsonBody> = {
  id: 'json',
  accepts: isJsonPath,
  compare({ before, after }, tools) {
    const [old, now] = [readJson(before), readJson(after)];
    if (!old?.exact || !now?.exact) return null;
    const { places, ...result } = reviewJson(old.value, now.value, tools);
    const lines = places.map(({ change, side, path }): SourceLine => ({ change, side, line: (side === 'after' ? now : old).lineOf(path)! }));
    return { ...result, lines, compose: (rejected) => now.write(result.compose(rejected)) };
  },
  isValid: (text) => readJson(text) !== null,
};
