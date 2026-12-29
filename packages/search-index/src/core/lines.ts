import type { FoundHeading, LineMatch, LinkPlace } from '../contract/types';

const MAX_LINE = 300;
const BEFORE = 60;

/** 한 줄이 아주 긴 파일(JSON 등)도 있어 찾은 자리 둘레만 남긴다 */
export function shorten<T extends LineMatch>(match: T): T {
  if (match.text.length <= MAX_LINE) return match;
  const from = Math.max(0, match.ranges[0]![0] - BEFORE);
  const to = from + MAX_LINE;
  const ranges = match.ranges.filter(([start, end]) => start >= from && end <= to).map(([start, end]): [number, number] => [start - from, end - from]);
  // 찾은 말이 한 줄의 한도보다 길면 보이는 데까지만 짚는다
  return { ...match, text: match.text.slice(from, to), ranges: ranges.length > 0 ? ranges : [[match.ranges[0]![0] - from, MAX_LINE]] };
}

export function findLines(content: string, { text, matchCase, limit }: { text: string; matchCase: boolean; limit: number }): LineMatch[] {
  const wanted = matchCase ? text : text.toLowerCase();
  const found: LineMatch[] = [];
  let left = limit;
  for (const [index, line] of content.split('\n').entries()) {
    if (left <= 0) break;
    const source = matchCase ? line : line.toLowerCase();
    const ranges: [number, number][] = [];
    for (let at = source.indexOf(wanted); at >= 0 && left > 0; at = source.indexOf(wanted, at + wanted.length)) {
      ranges.push([at, at + wanted.length]);
      left -= 1;
    }
    if (ranges.length > 0) found.push(shorten({ line: index + 1, text: line.replace(/\r$/, ''), ranges }));
  }
  return found;
}

/** 글 안의 자리들을 줄로 바꾼다. 한 줄에 여럿이면 하나로 묶는다. spots는 앞에서부터 */
export function placesOf(content: string, spots: readonly { start: number; end: number }[], headings: readonly FoundHeading[]): LinkPlace[] {
  const places: LinkPlace[] = [];
  let line = 1;
  let lineStart = 0;
  for (const { start, end } of spots) {
    for (let next = content.indexOf('\n', lineStart); next >= 0 && next < start; next = content.indexOf('\n', lineStart)) {
      lineStart = next + 1;
      line += 1;
    }
    const range: [number, number] = [start - lineStart, end - lineStart];
    const last = places.at(-1);
    if (last?.line === line) {
      last.ranges.push(range);
      continue;
    }
    const stop = content.indexOf('\n', lineStart);
    places.push({ line, text: content.slice(lineStart, stop < 0 ? undefined : stop).replace(/\r$/, ''), ranges: [range], heading: headings.findLast((heading) => heading.start <= start)?.text ?? null });
  }
  return places.map(shorten);
}

/** 글의 첫 줄. 속성과 빈 줄은 건너뛴다 */
export function firstLine(content: string): LineMatch {
  const lines = content.split('\n').map((line) => line.trim());
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  const at = lines.findIndex((line, index) => index > end && line !== '');
  return { line: Math.max(at, 0) + 1, text: (lines[at] ?? '').slice(0, MAX_LINE), ranges: [] };
}
