import type { Anchor, Uri } from 'contracts';
import { readTextTree, splitText } from './documentText';
import { isOutline } from './editorRegistry';

export interface TextSpan {
  start: number;
  end: number;
}

/** 표기와 빈칸을 뺀 글. 화면에 보이는 글과 파일의 글을 맞대어 볼 때 쓴다 */
export interface PlainText {
  text: string;
  /** 뺀 글의 몇 번째 글자가 원래 어디였는지 */
  at: number[];
}

const DROPPED = /[\s\u200b\ufeff*_`~#>|\\[\]()!:=^@-]/;

/** 파일의 글에서. 링크 주소처럼 화면에 보이지 않는 것도 뺀다 */
export function plainOfMarkdown(text: string): PlainText {
  const hidden = /\]\([^()\s]*(?:\([^()]*\)[^()\s]*)*(?:\s+"[^"]*")?\)|\[\^[^\]]+\]|<[^>\n]+>|^\s*\d+[.)]\s/gm;
  const skip: TextSpan[] = [];
  for (const match of text.matchAll(hidden)) skip.push({ start: match.index, end: match.index + match[0].length });
  // `[wikilink target="문서" heading="제목" label="보일 글"]`은 화면에 보이는 값만 남긴다
  for (const match of text.matchAll(/\[(?:wikilink|mention|tag|date)\s[^\]\n]*\]/g)) {
    const values = new Map([...match[0].matchAll(/(\w+)="([^"]*)"/g)].map((found) => [found[1]!, { start: match.index + found.index + found[1]!.length + 2, end: match.index + found.index + found[0].length - 1 }]));
    const shown = values.has('label') ? ['label'] : ['target', 'heading', 'name', 'date', 'time', 'id'];
    let from = match.index;
    for (const name of shown) {
      const value = values.get(name);
      if (!value) continue;
      skip.push({ start: from, end: value.start });
      from = value.end;
    }
    skip.push({ start: from, end: match.index + match[0].length });
  }
  // `[[문서|보일 글]]`과 `![[넣은 것]]`
  for (const match of text.matchAll(/(!?)\[\[([^[\]\n]+)\]\]/g)) {
    const label = match[2]!.indexOf('|');
    if (match[1]) skip.push({ start: match.index, end: match.index + match[0].length });
    else if (label >= 0) skip.push({ start: match.index, end: match.index + 2 + label + 1 });
  }
  for (const match of text.matchAll(/^>\s*\[!\w+\][+-]?.*$/gm)) skip.push({ start: match.index, end: match.index + match[0].length });
  skip.sort((a, b) => a.start - b.start);
  let next = 0;
  return keep(text, (index) => {
    while (skip[next] && skip[next]!.end <= index) next += 1;
    return !(skip[next] && skip[next]!.start <= index);
  });
}
/** 화면의 글에서 */
export const plainOf = (text: string): PlainText => keep(text, () => true);

function keep(text: string, shown: (index: number) => boolean): PlainText {
  let kept = '';
  const at: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (DROPPED.test(char) || !shown(index)) continue;
    kept += char;
    at.push(index);
  }
  return { text: kept, at };
}

/** 뺀 글에서 몇 번째로 나오는 것인지까지 맞춰 찾는다. 없으면 처음 것 */
export function findPlain(plain: PlainText, wanted: string, nth = 1): TextSpan | null {
  if (!wanted) return null;
  let found = -1;
  let first = -1;
  for (let count = 0; count < nth; count += 1) {
    const next = plain.text.indexOf(wanted, found + 1);
    if (next < 0) {
      found = first;
      break;
    }
    if (first < 0) first = next;
    found = next;
  }
  return found < 0 ? null : { start: plain.at[found]!, end: plain.at[found + wanted.length - 1]! + 1 };
}

export const countBefore = (text: string, wanted: string, before: number): number => {
  let count = 0;
  for (let at = text.indexOf(wanted); at >= 0 && at < before; at = text.indexOf(wanted, at + 1)) count += 1;
  return count;
};

/** 앞뒤 글까지 견주어 인용한 자리를 찾는다. 글자 그대로 없으면 표기를 빼고 찾는다 */
export function findQuote(text: string, { exact, prefix = '', suffix = '' }: { exact: string; prefix?: string; suffix?: string }): TextSpan | null {
  let best: { start: number; score: number } | null = null;
  for (let at = text.indexOf(exact); at >= 0; at = text.indexOf(exact, at + 1)) {
    const score = common(text.slice(0, at), prefix, true) + common(text.slice(at + exact.length), suffix, false);
    if (!best || score > best.score) best = { start: at, score };
  }
  if (best) return { start: best.start, end: best.start + exact.length };
  return findPlain(plainOfMarkdown(text), plainOf(exact).text);
}
function common(text: string, wanted: string, fromEnd: boolean): number {
  let count = 0;
  while (count < wanted.length && count < text.length && (fromEnd ? text.at(-1 - count) === wanted.at(-1 - count) : text[count] === wanted[count])) count += 1;
  return count;
}

/** 글 문서에서 자리를 찾는다. 아웃라인의 불릿과 원문의 쪽은 여기서 찾지 않는다 */
export function locate(uri: Uri, text: string, anchor: Anchor): TextSpan | null {
  switch (anchor.kind) {
    case 'text':
      return anchor.end <= text.length ? { start: anchor.start, end: anchor.end } : null;
    case 'quote':
      return findQuote(text, anchor);
    case 'node': {
      const block = readTextTree(uri, text).find(({ nodeId }) => nodeId === anchor.nodeId);
      if (!block) return null;
      const { range } = anchor;
      return range && block.start + range.end <= block.end ? { start: block.start + range.start, end: block.start + range.end } : { start: block.start, end: block.end };
    }
    default:
      return null;
  }
}

const CONTEXT = 24;
/** 글이 바뀌어도 다시 찾을 수 있게 앞뒤 글과 함께 적는다 */
export const quoteAt = (text: string, { start, end }: TextSpan): Extract<Anchor, { kind: 'quote' }> => ({
  kind: 'quote',
  exact: text.slice(start, end),
  prefix: text.slice(Math.max(0, start - CONTEXT), start),
  suffix: text.slice(end, end + CONTEXT),
});

/**
 * 골라 둔 블록들이 파일의 어디인지. 적힌 그대로를 먼저 찾고, 편집기가 다르게 적는 표기면 화면에서 찾은 자리(shown)를 줄 단위로 넓힌다.
 * 똑같은 글이 여럿이면 화면의 자리와 겹치는 것, 그림처럼 보이는 글이 없으면 nth번째 것
 */
export function spanOfBlocks(text: string, { markdown, shown, nth }: { markdown: string; shown: TextSpan | null; nth: number }): TextSpan | null {
  const found: TextSpan[] = [];
  for (let at = markdown ? text.indexOf(markdown) : -1; at >= 0; at = text.indexOf(markdown, at + 1)) found.push({ start: at, end: at + markdown.length });
  if (!shown) return found[nth - 1] ?? found[0] ?? null;
  const own = found.find(({ start, end }) => start <= shown.start && shown.end <= end);
  if (own) return own;
  const end = text.indexOf('\n', shown.end);
  return { start: text.lastIndexOf('\n', shown.start - 1) + 1, end: end < 0 ? text.length : text[end - 1] === '\r' ? end - 1 : end };
}

/** 오래 두어도 되는 자리. 아웃라인의 불릿은 번호가 남지만, Markdown의 블록 번호는 글이 바뀌면 달라진다 */
export function lastingAnchor(uri: Uri, text: string, anchor: Anchor): Anchor {
  if (isOutline(uri) || (anchor.kind !== 'node' && anchor.kind !== 'text')) return anchor;
  const span = locate(uri, text, anchor);
  return span ? quoteAt(text, span) : anchor;
}
/** 글이 바뀐 뒤의 자리. 그대로거나 따라갈 수 없으면 받은 것 */
export function followAnchor(uri: Uri, previous: string, text: string, anchor: Anchor | null): Anchor | null {
  if (isOutline(uri) || anchor?.kind !== 'quote') return anchor;
  const before = locate(uri, previous, anchor);
  const after = before && followSpan(previous, text, before);
  if (!after || text.slice(after.start, after.end).trim() === '') return anchor;
  const next = quoteAt(text, after);
  return next.exact === anchor.exact && next.prefix === anchor.prefix && next.suffix === anchor.suffix ? anchor : next;
}

/** 고른 자리를 블록과 그 안의 범위로 */
export function nodeAt(uri: Uri, text: string, { start, end }: TextSpan): Extract<Anchor, { kind: 'node' }> | null {
  const block = readTextTree(uri, text).findLast((candidate) => candidate.start <= start && start < candidate.end) ?? splitText(uri, text).find((candidate) => candidate.start <= start && start < candidate.end);
  if (!block) return null;
  const last = Math.min(end, block.end);
  const whole = start === block.start && last === block.end;
  return { kind: 'node', nodeId: block.nodeId, range: whole ? null : { start: start - block.start, end: last - block.start } };
}

/** 글이 바뀐 뒤 그 자리. 바뀐 곳의 앞이나 뒤면 밀고, 안이면 늘이거나 줄인다. 통째로 지워졌으면 null */
export function followSpan(before: string, after: string, { start, end }: TextSpan): TextSpan | null {
  const most = Math.min(before.length, after.length);
  let head = 0;
  while (head < most && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < most - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const changedEnd = before.length - tail;
  const shift = after.length - before.length;
  const next = {
    start: start >= changedEnd ? start + shift : Math.min(start, head),
    end: end <= head ? end : end >= changedEnd ? end + shift : after.length - tail,
  };
  return next.end > next.start ? next : null;
}
