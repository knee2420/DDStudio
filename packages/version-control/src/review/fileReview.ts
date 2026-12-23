import type { FormatRegistry } from '../contract/format';
import type { Annotation, FileContent, FileDiffEntry, FileReview, ReviewChange } from '../contract/types';
import { sameContent } from '../lib/content';
import type { LinkCheck } from './links';

export interface FileReviewInput {
  entry: FileDiffEntry;
  before: FileContent | null;
  after: FileContent | null;
  annotations: readonly Annotation[];
  checkLinks: LinkCheck;
  ignoreWhitespace: boolean;
}

/** 형식에 상관없이 같은 것만 다룬다: 옮김, 추가와 삭제, 적어 둔 이유, 끊어진 링크 */
export function reviewFile({ entry, before, after, annotations, checkLinks, ignoreWhitespace }: FileReviewInput, formats: FormatRegistry): FileReview {
  const whole: ReviewChange[] = [];
  if (entry.oldPath) whole.push({ id: 'path', kind: 'moved', target: 'path', label: `${entry.oldPath} → ${entry.path}`, requires: [] });
  const only = before === null ? 'added' : after === null ? 'removed' : undefined;
  if (only) whole.push({ id: 'file', kind: only, target: 'file', label: entry.path, requires: [] });

  // 새 파일과 지운 파일은 나누지 않고 통째로 정한다. 내용은 같은 화면으로 보여 준다
  const { body, changes: inside, compose, shown = [], lines = [], isAt, links } = formats.compare({ path: entry.path, before: (before ?? after)!, after: (after ?? before)!, ignoreWhitespace }, only);
  // 견줄 것이 없는데 파일은 다르다면(보기 상태, 숨긴 공백) 통째로 정할 수 있게 한다
  const onlyHidden = !only && inside.length === 0 && !sameContent(before, after);
  if (onlyHidden) inside.push({ id: 'format', kind: 'format', target: 'format', label: '', requires: [] });

  const linksOf = (content: FileContent | null) => (typeof content === 'string' ? (links?.(content) ?? []) : []);
  const mine = annotations.filter((note) => note.path === entry.path || note.path === entry.oldPath);
  const explained = inside.map((change) => {
    const note = mine.find(({ anchor }) => anchor !== undefined && (isAt ? isAt(anchor, change) : change.label === anchor));
    return note ? { ...change, reason: note.reason } : change;
  });
  return {
    entry,
    before,
    after,
    changes: [...whole, ...explained],
    body,
    shown,
    lines,
    onlyHidden,
    reason: mine.find((note) => note.anchor === undefined)?.reason,
    brokenLinks: checkLinks(entry.path, entry.oldPath ?? entry.path, linksOf(before), linksOf(after)),
    compose(rejected) {
      if (only) return (after ?? before)!;
      const undone = inside.filter((change) => rejected.has(change.id));
      if (undone.length === 0) return after!;
      return undone.length === inside.length ? before! : compose(rejected);
    },
  };
}
