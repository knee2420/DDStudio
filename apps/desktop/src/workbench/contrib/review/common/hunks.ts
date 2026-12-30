import type { Hunk, Uri } from 'contracts';
import type { FileReview, OutlineBody, TextBlock, TextBody } from 'version-control';
import { hashText } from '../../../../base/common/ids';
import { quoteAt, nodeAt } from '../../../../editor/common/anchors';
import { compareText } from '../../../../editor/common/documentCompare';
import { headingBefore, readBlocks } from '../../../../editor/common/documentText';

/** 고친 곳에 적어 둘 것. 글과 자리는 견주어 얻는다 */
export type HunkOrigin = Pick<Hunk, 'batchId' | 'taskId' | 'alsoBy' | 'reason' | 'refs'>;
export interface ComparedHunk {
  hunk: Hunk;
  /** 견주는 쪽이 붙인 번호. 일부만 거절할 때 쓴다 */
  changeId: string;
  /** 고치기 전 글의 어디인지. 더하기만 한 곳은 두 줄의 사이다 */
  was: { from: number; to: number } | { nodeId: string } | null;
}

/** 누구의 것인지는 `settleOrigins`가 채운다 */
const UNKNOWN: HunkOrigin = { batchId: 'batch', taskId: 'task', alsoBy: [], reason: '', refs: [] };
export interface ComparedText {
  review: FileReview | null;
  hunks: ComparedHunk[];
  /** 따로 묻지 않는 빈 줄 차이의 번호. 하나라도 승인하면 함께 승인되고, 모두 거절할 때 함께 되돌린다 */
  blankChangeId: string | null;
}
/** 앞뒤 글을 견주어 고친 곳을 만든다. 같은 곳은 다시 견주어도 같은 번호다 */
export function compareHunks(uri: Uri, before: string, after: string): ComparedText {
  const review = compareText(uri, before, after);
  if (!review) return { review, hunks: [], blankChangeId: null };
  const blank = review.changes.length > 1 ? review.changes.find(({ target, label }) => target === 'format' && label === '') : undefined;
  const lines = lineStarts(after);
  const seen = new Map<string, number>();
  const blocks = readBlocks(uri, after);
  const hunks = review.changes.filter((change) => change !== blank).map((change): ComparedHunk => {
    const isFormat = change.target === 'format';
    const place = isFormat ? FORMAT : textsOf(review, change.id, change.label, after, lines);
    const hash = hashText(`${change.kind}\n${change.target}\n${place.before}\n${place.after}`);
    const nth = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, nth);
    const hunkId = `hunk_${hash}${nth === 1 ? '' : `_${nth}`}`;
    const anchor = place.nodeId !== null ? ({ kind: 'node', nodeId: place.nodeId, range: null } as const) : place.span ? (nodeAt(uri, after, place.span) ?? quoteAt(after, place.span)) : null;
    const heading = anchor?.kind === 'node' ? headingBefore(blocks, anchor.nodeId) : null;
    return {
      changeId: change.id,
      was: place.was,
      hunk: {
        hunkId,
        ...UNKNOWN,
        target: { uri, sourceId: null, snapshotId: null, anchor, label: heading ?? (isFormat ? `줄바꿈이나 빈 줄만 달라졌습니다${change.label && ` (${change.label})`}` : change.label) },
        group: place.group,
        before: place.before,
        after: place.after,
        as: 'edit',
        status: 'waiting',
      },
    };
  });
  return { review, hunks, blankChangeId: blank?.id ?? null };
}

const isSamePlace = (a: ComparedHunk['was'], b: ComparedHunk['was']): boolean =>
  a !== null && b !== null && ('nodeId' in a ? 'nodeId' in b && a.nodeId === b.nodeId : !('nodeId' in b) && a.from <= b.to && b.from <= a.to);

/**
 * 새로 나온 고친 곳이 누구의 것인지 정한다. `known`에 이미 있는 것은 그대로다.
 * 같은 곳을 앞서 고친 일이 있으면 그 일도 함께 남기고(`by`가 있을 때), 사람이 손본 것이면 앞의 것을 그대로 잇는다(`by`가 null)
 */
export function settleOrigins(hunks: readonly ComparedHunk[], previous: readonly ComparedHunk[], known: ReadonlyMap<string, HunkOrigin>, by: HunkOrigin | null, last: HunkOrigin): ComparedHunk[] {
  const now = new Set(hunks.map(({ hunk }) => hunk.hunkId));
  const gone = previous.filter(({ hunk }) => !now.has(hunk.hunkId));
  return hunks.map((item): ComparedHunk => {
    const own = known.get(item.hunk.hunkId);
    if (own) return { ...item, hunk: { ...item.hunk, ...own } };
    const before = gone.filter(({ was }) => isSamePlace(was, item.was));
    if (!by) {
      const from = before[0] ?? (gone.length === 1 ? gone[0] : undefined);
      return { ...item, hunk: { ...item.hunk, ...(from ? originOf(from.hunk) : last) } };
    }
    const alsoBy = [...new Set(before.flatMap(({ hunk }) => [hunk.taskId, ...hunk.alsoBy]))].filter((taskId) => taskId !== by.taskId);
    return { ...item, hunk: { ...item.hunk, ...by, alsoBy } };
  });
}
export const originOf = ({ batchId, taskId, alsoBy, reason, refs }: HunkOrigin): HunkOrigin => ({ batchId, taskId, alsoBy, reason, refs });

interface Place {
  before: string;
  after: string;
  /** 새 글에서의 자리. 지운 곳이면 바로 뒤의 글 */
  span: { start: number; end: number } | null;
  nodeId: string | null;
  group: string | null;
  was: ComparedHunk['was'];
}

/** 글은 같고 줄바꿈이나 빈 줄만 다른 곳. 보일 글이 없어 `target.label`로 알린다 */
const FORMAT: Place = { before: '', after: '', span: null, nodeId: null, group: '빈 줄', was: null };

function textsOf(review: FileReview, changeId: string, label: string, after: string, lines: readonly number[]): Place {
  if (review.body.type === 'outline') {
    const { rows } = review.body as OutlineBody;
    const index = rows.findIndex((row) => row.change === changeId);
    const row = rows[index];
    const near = row?.after ?? rows.slice(index).find((next) => next.after)?.after ?? rows.slice(0, Math.max(0, index)).findLast((previous) => previous.after)?.after;
    return { before: row?.before?.text ?? '', after: row?.after?.text ?? '', span: null, nodeId: near?.id ?? null, group: '줄', was: row ? { nodeId: (row.before ?? row.after)!.id } : null };
  }
  if (review.body.type !== 'document' && review.body.type !== 'text') return { before: '', after: label, span: null, nodeId: null, group: null, was: null };
  const { rows, properties } = review.body as TextBody;
  const property = properties.find((row) => row.change === changeId);
  if (property) {
    const show = (value: unknown) => (value === undefined ? '' : `${property.key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
    return { before: show(property.before), after: show(property.after), span: null, nodeId: null, group: '속성', was: { nodeId: `property:${property.key}` } };
  }
  const own = rows.filter((row) => row.change === changeId);
  const join = (side: 'before' | 'after') => own.flatMap((row) => row[side]?.text ?? []).join('\n\n');
  const spanOf = (first: TextBlock, last: TextBlock) => ({ start: lines[first.startLine - 1]!, end: Math.min(after.length, (lines[last.endLine] ?? after.length + 1) - 1) });
  const added = own.flatMap((row) => row.after ?? []);
  const next = rows.slice(rows.findIndex((row) => row.change === changeId) + 1).find((row) => row.after)?.after ?? rows.findLast((row) => row.after)?.after;
  const removed = own.flatMap((row) => row.before ?? []);
  const above = rows.slice(0, rows.findIndex((row) => row.change === changeId)).findLast((row) => row.before)?.before?.endLine ?? 0;
  const was = removed.length > 0 ? { from: removed[0]!.startLine, to: removed.at(-1)!.endLine } : { from: above + 0.5, to: above + 0.5 };
  const shown = added[0] ?? own[0]?.before;
  return { before: join('before'), after: join('after'), nodeId: null, was, group: shown ? (shown.label ?? '본문') : null, span: added.length > 0 ? spanOf(added[0]!, added.at(-1)!) : next ? spanOf(next, next) : null };
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return starts;
}
