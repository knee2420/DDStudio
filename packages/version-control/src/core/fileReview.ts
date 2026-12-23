import { readJson } from './jsonText';
import { reviewJson } from './jsonReview';
import { isOutline, reviewOutline } from './outlineReview';
import { extension } from './paths';
import { reviewText } from './textReview';
import type { Annotation, DiffTools, FileContent, FileDiffEntry, FileReview, ReviewBody, ReviewChange, TextRow } from './types';

export const sameContent = (a: FileContent | null, b: FileContent | null): boolean => {
  if (a === null || b === null || typeof a === 'string' || typeof b === 'string') return a === b;
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
};

interface Parts {
  body: ReviewBody;
  changes: ReviewChange[];
  compose(rejected: ReadonlySet<string>): string;
}

/** 파일 종류에 맞게 견준다. 다룰 수 없는 모양이면 글로 견준다 */
function compare(path: string, before: string, after: string, ignoreWhitespace: boolean, tools: DiffTools): Parts {
  const [old, now] = ['json', 'outline'].includes(extension(path)) ? [readJson(before), readJson(after)] : [null, null];
  if (old && now) {
    const outline = isOutline(old.value) && isOutline(now.value) ? reviewOutline(old.value, now.value, tools) : null;
    if (outline) return { ...outline, compose: (rejected) => now.write(outline.compose(rejected)) };
    if (old.exact && now.exact) {
      const json = reviewJson(old.value, now.value, tools);
      return { ...json, compose: (rejected) => now.write(json.compose(rejected)) };
    }
  }
  return reviewText(before, after, { document: ['md', 'markdown'].includes(extension(path)), ignoreWhitespace }, tools);
}

export interface FileReviewInput {
  entry: FileDiffEntry;
  before: FileContent | null;
  after: FileContent | null;
  annotations: readonly Annotation[];
  brokenLinks: string[];
  ignoreWhitespace: boolean;
}

export function reviewFile({ entry, before, after, annotations, brokenLinks, ignoreWhitespace }: FileReviewInput, tools: DiffTools): FileReview {
  const whole: ReviewChange[] = [];
  if (entry.oldPath) whole.push({ id: 'path', kind: 'moved', target: 'path', label: `${entry.oldPath} → ${entry.path}`, requires: [] });
  const single = before === null || after === null;
  if (single) whole.push({ id: 'file', kind: before === null ? 'added' : 'removed', target: 'file', label: entry.path, requires: [] });

  let parts: Omit<Parts, 'compose'> & { compose(rejected: ReadonlySet<string>): FileContent };
  if (typeof (before ?? after) !== 'string' || typeof (after ?? before) !== 'string') {
    parts = {
      body: { type: 'binary', before: typeof before === 'string' ? new TextEncoder().encode(before) : before, after: typeof after === 'string' ? new TextEncoder().encode(after) : after },
      changes: single || sameContent(before, after) ? [] : [{ id: 'content', kind: 'modified', target: 'file', label: entry.path, requires: [] }],
      compose: (rejected) => (rejected.has('content') ? before! : (after ?? before)!),
    };
  } else {
    // 새 파일과 지운 파일은 나누지 않고 통째로 정한다. 내용은 같은 화면으로 보여 준다
    const same = (before ?? after) as string;
    parts = compare(entry.path, single ? same : (before as string), single ? same : (after as string), ignoreWhitespace, tools);
    if (single && 'rows' in parts.body) parts = { ...parts, body: oneSided(parts.body, before === null) };
  }

  const inside = parts.changes;
  // 견줄 것이 없는데 파일은 다르다면(보기 상태, 숨긴 공백) 통째로 정할 수 있게 한다
  if (!single && inside.length === 0 && !sameContent(before, after)) inside.push({ id: 'format', kind: 'format', target: 'format', label: '', requires: [] });

  const mine = annotations.filter((note) => note.path === entry.path || note.path === entry.oldPath);
  const changes = [...whole, ...inside].map((change) => {
    const note = mine.find(({ anchor }) => anchor !== undefined && describes(anchor, change, parts.body));
    return note ? { ...change, reason: note.reason } : change;
  });
  return {
    entry,
    before,
    after,
    changes,
    body: parts.body,
    reason: mine.find((note) => note.anchor === undefined)?.reason,
    brokenLinks,
    compose(rejected) {
      if (single) return (after ?? before)!;
      const undone = inside.filter((change) => rejected.has(change.id));
      if (undone.length === 0) return after;
      return undone.length === inside.length ? before : parts.compose(rejected);
    },
  };
}

function oneSided(body: ReviewBody, added: boolean): ReviewBody {
  if (body.type === 'document' || body.type === 'text') {
    const rows = body.rows.map((row): TextRow => ({ ...row, ...(added ? { before: null } : { after: null }) }));
    const properties = body.properties.map(({ key, change, after }) => ({ key, change, ...(added ? { after } : { before: after }) }));
    return { ...body, rows, properties, ...(added ? { before: '' } : { after: '' }) };
  }
  if (body.type === 'outline') return { ...body, rows: body.rows.map((row) => ({ ...row, ...(added ? { before: null } : { after: null }) })) };
  return body;
}

/** 적어 둔 자리(글의 일부, 속성 이름, 노드 id)가 이 변경을 가리키는지 */
function describes(anchor: string, change: ReviewChange, body: ReviewBody): boolean {
  if (change.id === `property:${anchor}` || change.id === `node:${anchor}` || (change.target === 'value' && change.label === anchor)) return true;
  if (body.type !== 'document' && body.type !== 'text') return false;
  return body.rows.some((row) => row.change === change.id && [row.before, row.after].some((block) => block?.text.includes(anchor)));
}
