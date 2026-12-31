import type { ReviewChange } from '../../contract/types';
import type { TextBlock, TextBody, TextRow } from './types';

export type PaneTone = 'added' | 'removed' | 'modified' | 'moved';

/** 화면에 놓을 블록 하나 */
export interface PaneRow {
  /** 그 화면의 글에서 첫 줄과 마지막 줄. 1부터 센다 */
  lines: [first: number, last: number];
  change: string | null;
  tone: PaneTone | null;
  /** 낱말로 견줄 상대편의 글. gone이면 사라진 글도 제자리에 함께 보인다 */
  other?: { text: string; is: 'before' | 'after'; gone?: true };
}

/** 편집기 하나에 띄울 글과, 그 위에 입힐 변경 */
export interface TextPane {
  markdown: string;
  /** null은 상대편에만 있는 자리. 나란히 볼 때 두 화면의 같은 차례끼리 짝이다 */
  rows: Array<PaneRow | null>;
}

export interface PropertyPaneRow {
  name: string;
  /** 어느 쪽의 값을 보일지 */
  side: 'before' | 'after';
  value: unknown;
  change: string | null;
  tone: PaneTone | null;
}

export type PaneLayout = 'split' | 'unified';

/** 여는 줄과 닫는 줄은 혼자서는 읽을 수 없는 글이다 */
const isWhole = ({ before, after }: TextRow) => !before?.part && !after?.part;
const other = (block: TextBlock | null, is: 'before' | 'after') => block && { text: block.text, is };
const plain = (text: string) => text.replaceAll('\r\n', '\n');

/**
 * 비교 결과를 원래 편집기에 띄울 모양으로 바꾼다. 나란히면 앞과 뒤 둘, 통합이면 뒤의 글에 지운 블록을 끼워 넣은 하나다.
 * fitsInline은 고친 블록을 하나로 겹쳐 낱말만 칠해도 되는지다. 아니면 옛 블록과 새 블록을 모두 보인다
 */
export function textPanes(body: TextBody, changes: readonly ReviewChange[], layout: PaneLayout, fitsInline: (before: string, after: string) => boolean): TextPane[] {
  const moved = new Set(changes.filter(({ kind }) => kind === 'moved').map(({ id }) => id));
  const side = (name: 'before' | 'after'): TextPane => {
    const opposite = name === 'before' ? 'after' : 'before';
    return {
      markdown: body[name],
      rows: body.rows.map((row) => {
        const block = row[name];
        if (!block) return null;
        const theirs = row.change !== null && isWhole(row) && other(row[opposite], opposite);
        // 새 파일과 지운 파일은 상대편이 통째로 비어 있다
        const alone = row[opposite] === null;
        const tone = row.change === null && !alone ? null : row.change !== null && moved.has(row.change) ? 'moved' : name === 'before' ? 'removed' : 'added';
        return { lines: [block.startLine, block.endLine], change: row.change, tone, ...(theirs && { other: theirs }) };
      }),
    };
  };
  if (layout === 'split') return [side('before'), side('after')];
  if (body.rows.every((row) => row.after === null)) return [side('before')];

  // 옛 블록은 바로 앞 블록의 끝 줄 뒤에 끼운다
  const olds = new Map<number, Array<{ block: TextBlock; row: PaneRow }>>();
  const shown: Array<{ row: PaneRow; at?: TextBlock }> = [];
  let last = body.rows.find((row) => row.after)!.after!.startLine - 1;
  const insert = (block: TextBlock, row: Omit<PaneRow, 'lines'>) => {
    const placed: PaneRow = { lines: [0, 0], ...row };
    olds.set(last, [...(olds.get(last) ?? []), { block, row: placed }]);
    shown.push({ row: placed });
  };
  for (const row of body.rows) {
    const { before, after, change } = row;
    if (!after) {
      insert(before!, { change, tone: 'removed' });
      continue;
    }
    let look: Omit<PaneRow, 'lines'> = { change, tone: change !== null && moved.has(change) ? 'moved' : !before ? 'added' : change === null ? null : 'modified' };
    if (change !== null && before && isWhole(row)) {
      if (fitsInline(before.text, after.text)) look = { ...look, other: { ...other(before, 'before')!, gone: true } };
      else {
        insert(before, { change, tone: 'removed', other: other(after, 'after')! });
        look = { change, tone: 'added', other: other(before, 'before')! };
      }
    }
    shown.push({ row: { lines: [0, 0], ...look }, at: after });
    last = after.endLine;
  }

  const lines = plain(body.after).split('\n');
  const kinds = new Map(body.rows.flatMap(({ after }) => (after ? [[after.startLine, after.role] as const, [after.endLine, after.role] as const] : [])));
  const out: string[] = [];
  const moves: number[] = [0];
  const put = (at: number) => {
    let previous = kinds.get(at);
    for (const { block, row } of olds.get(at) ?? []) {
      // 목록이 아니면 빈 줄이 있어야 앞뒤 문단과 붙지 않는다
      if (out.length > 0 && out.at(-1)!.trim() !== '' && !(previous === 'listItem' && block.role === 'listItem')) out.push('');
      const start = out.length + 1;
      out.push(...plain(block.text).split('\n'));
      row.lines = [start, out.length];
      previous = block.role;
    }
    const next = lines[at];
    if (olds.has(at) && next !== undefined && next.trim() !== '' && !(previous === 'listItem' && kinds.get(at + 1) === 'listItem')) out.push('');
  };
  put(0);
  lines.forEach((line, index) => {
    out.push(line);
    moves.push(out.length);
    put(index + 1);
  });
  for (const { row, at } of shown) if (at) row.lines = [moves[at.startLine]!, moves[at.endLine]!];
  return [{ markdown: out.join('\n'), rows: shown.map(({ row }) => row) }];
}

/** 문서 속성도 같은 차례로 놓는다. 통합이면 고친 속성은 옛 값과 새 값이 한 줄씩이다 */
export function propertyPanes(body: TextBody, layout: PaneLayout): Array<Array<PropertyPaneRow | null>> {
  const row = ({ key, change, ...values }: TextBody['properties'][number], side: 'before' | 'after'): PropertyPaneRow | null =>
    side in values ? { name: key, side, value: values[side], change, tone: change === null && 'before' in values && 'after' in values ? null : side === 'before' ? 'removed' : 'added' } : null;
  if (layout === 'split') return (['before', 'after'] as const).map((side) => body.properties.map((property) => row(property, side)));
  return [body.properties.flatMap((property) => (property.change === null && 'after' in property ? [row(property, 'after')] : [row(property, 'before'), row(property, 'after')].filter((shown) => shown !== null)))];
}
