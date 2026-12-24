import { parseOutline, serializeOutline, type OutlineDocument } from 'editor-outline';
import { resolveMerge } from 'version-control';
import { PATH, versionControl } from './versionControl';

export type Side = 'mine' | 'theirs';

/** 양쪽에서 같은 칸을 다르게 고친 곳 */
export interface Clash {
  /** 줄과 칸이 같으면 같다 */
  id: string;
  /** 고친 칸이 줄의 글이 아닐 때, 어느 줄인지 */
  where: string | null;
  field: string;
  mine: string;
  theirs: string;
}

export type Merged =
  | { document: OutlineDocument; /** 한쪽이 지웠지만 다른 쪽이 고쳐서 남긴 줄 */ kept: readonly string[] }
  /** 겹친 곳을 정해야 합칠 수 있다 */
  | { clashes: Clash[] };

const FIELDS: Record<string, string> = { text: '글', note: '메모', isCompleted: '빼고 보기', title: '제목' };

/** 같은 문서(base)에서 갈라진 둘을 합친다. choices에는 겹친 곳마다 고른 쪽을 준다 */
export function mergeDocuments(base: OutlineDocument, mine: OutlineDocument, theirs: OutlineDocument, choices: ReadonlyMap<string, { side: Side; clash: Clash }> = new Map()): Merged {
  const merge = versionControl.merge(PATH, serializeOutline(base), serializeOutline(mine), serializeOutline(theirs));
  const clashes = merge.regions.flatMap((region): Clash[] => {
    if (region.type !== 'conflict') return [];
    const field = region.id.slice(region.id.lastIndexOf(':') + 1);
    return [{ id: region.id, where: field === 'text' ? null : (region.label ?? null), field: FIELDS[field] ?? field, mine: read(region.local), theirs: read(region.external) }];
  });
  const chosen = new Map(
    clashes.flatMap(({ id, mine, theirs }) => {
      const choice = choices.get(id);
      // 고르는 사이에 또 바뀌었으면 다시 묻는다
      if (!choice || choice.clash.mine !== mine || choice.clash.theirs !== theirs) return [];
      return [[id, choice.side === 'mine' ? ('local' as const) : ('external' as const)]];
    }),
  );
  const text = merge.text ?? resolveMerge(merge, chosen);
  if (text === null) return { clashes };
  const result = parseOutline(text);
  if (!result.success) throw new Error('합친 것을 아웃라인으로 읽을 수 없습니다.');
  return { document: result.document, kept: merge.kept ?? [] };
}

/** 충돌한 줄은 `"note": "…",` 모양이다. 지웠으면 비어 있다 */
function read(lines: readonly string[]): string {
  if (lines.length === 0) return '';
  const [value] = Object.values(JSON.parse(`{${lines.join('\n').replace(/,\s*$/, '')}}`) as Record<string, unknown>);
  return typeof value === 'string' ? value : typeof value === 'boolean' ? (value ? '켬' : '끔') : JSON.stringify(value);
}
