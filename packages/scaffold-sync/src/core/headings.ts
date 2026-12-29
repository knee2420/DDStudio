import type { Heading, HeadingEdit, HeadingMove } from '../contract/types';

const clamp = (level: number): number => Math.min(6, Math.max(1, level));

interface Line {
  text: string;
  start: number;
  /** 줄바꿈까지 */
  end: number;
}
/** 제목이 될 수 있는 줄만. 울타리와 속성 안의 줄은 뺀다 */
function openLines(markdown: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  let fence: string | null = null;
  let isProperties = /^---\r?\n/.test(markdown) && /\r?\n---[ \t]*(\r?\n|$)/.test(markdown.slice(3));
  while (start < markdown.length) {
    const next = markdown.indexOf('\n', start);
    const end = next < 0 ? markdown.length : next + 1;
    const text = markdown.slice(start, end).replace(/\r?\n$/, '');
    if (isProperties) isProperties = start === 0 || !/^---[ \t]*$/.test(text);
    else {
      const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
      if (fence === null && mark) fence = mark[1]!;
      else if (fence !== null) {
        if (mark && mark[1]![0] === fence[0] && mark[1]!.length >= fence.length && mark[2]!.trim() === '') fence = null;
      } else lines.push({ text, start, end });
    }
    start = end;
  }
  return lines;
}

export function readHeadings(markdown: string): Heading[] {
  const headings: Heading[] = [];
  for (const { text, start, end } of openLines(markdown)) {
    const found = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(text);
    if (!found) continue;
    headings.push({ id: `h${headings.length}`, level: found[1]!.length, title: (found[2] ?? '').trim(), start, bodyStart: end, bodyEnd: markdown.length, end: markdown.length, parentId: null });
  }
  headings.forEach((heading, index) => {
    heading.bodyEnd = headings[index + 1]?.start ?? markdown.length;
    heading.end = headings.slice(index + 1).find(({ level }) => level <= heading.level)?.start ?? markdown.length;
    heading.parentId = headings.slice(0, index).findLast(({ level }) => level < heading.level)?.id ?? null;
  });
  return headings;
}
/** 이 자리가 든 제목. 첫 제목보다 앞이면 null */
export const headingAt = (headings: readonly Heading[], offset: number): Heading | null => headings.findLast(({ start }) => start <= offset) ?? null;

/** 글을 고친 뒤 앞의 번호를 이어 준다. 이름이 같은 것을 차례대로 잇고, 남은 것은 같은 자리의 것을 잇는다 */
export function keepIds(before: readonly Heading[], after: readonly Heading[], createId: () => string): Heading[] {
  const left = [...before];
  const ids = new Map<Heading, string>();
  for (const heading of after) {
    const at = left.findIndex(({ title }) => title === heading.title);
    if (at >= 0) ids.set(heading, left.splice(at, 1)[0]!.id);
  }
  after.forEach((heading, index) => {
    if (ids.has(heading)) return;
    const same = before[index];
    const at = same ? left.indexOf(same) : -1;
    ids.set(heading, at >= 0 && same!.level === heading.level ? left.splice(at, 1)[0]!.id : createId());
  });
  const next = new Map(after.map((heading) => [heading.id, ids.get(heading)!]));
  return after.map((heading) => ({ ...heading, id: next.get(heading.id)!, parentId: heading.parentId && next.get(heading.parentId)! }));
}

const newline = (markdown: string): string => (markdown.includes('\r\n') ? '\r\n' : '\n');
/** 이 덩어리의 제목들을 함께 깊게, 얕게 */
function shift(section: string, by: number): string {
  if (by === 0) return section;
  let text = '';
  let from = 0;
  for (const { start, level } of readHeadings(section)) {
    const hashes = section.indexOf('#', start);
    text += section.slice(from, hashes) + '#'.repeat(clamp(level + by));
    from = hashes + level;
  }
  return text + section.slice(from);
}
/** 덩어리 사이에 빈 줄 하나가 있게 */
function join(before: string, section: string, after: string, line: string): { markdown: string; at: number } {
  const lead = before === '' || /\n\r?\n$/.test(before) ? '' : before.endsWith('\n') ? line : line + line;
  const tail = after === '' ? (section.endsWith('\n') ? '' : line) : /\n\r?\n$/.test(section) ? '' : section.endsWith('\n') ? line : line + line;
  return { markdown: before + lead + section + tail + after, at: before.length + lead.length };
}
const idAt = (markdown: string, start: number): string | null => readHeadings(markdown).find((heading) => heading.start === start)?.id ?? null;

export function moveHeading(markdown: string, id: string, { to, where }: HeadingMove): HeadingEdit {
  const headings = readHeadings(markdown);
  const moved = headings.find((heading) => heading.id === id);
  const target = headings.find((heading) => heading.id === to);
  if (!moved || (to !== null && !target)) return { markdown, id };
  if (target && target.start >= moved.start && target.start < moved.end) return { markdown, id };
  const at = !target ? markdown.length : where === 'before' ? target.start : target.end;
  const level = !target ? Math.min(...headings.map((heading) => heading.level)) : where === 'inside' ? target.level + 1 : target.level;
  const section = shift(markdown.slice(moved.start, moved.end), clamp(level) - moved.level);
  const [before, after] = at <= moved.start ? [markdown.slice(0, at), markdown.slice(at, moved.start) + markdown.slice(moved.end)] : [markdown.slice(0, moved.start) + markdown.slice(moved.end, at), markdown.slice(at)];
  const next = join(before, section, after, newline(markdown));
  return { markdown: next.markdown, id: idAt(next.markdown, next.at) };
}
/** 아래 제목까지 한 단계 깊게(1)나 얕게(-1). 끝까지 갔으면 그대로 */
export function shiftHeading(markdown: string, id: string, by: 1 | -1): HeadingEdit {
  const headings = readHeadings(markdown);
  const heading = headings.find((each) => each.id === id);
  if (!heading || heading.level + by < 1 || headings.some((each) => each.start >= heading.start && each.start < heading.end && each.level + by > 6)) return { markdown, id };
  return { markdown: markdown.slice(0, heading.start) + shift(markdown.slice(heading.start, heading.end), by) + markdown.slice(heading.end), id };
}
const oneLine = (title: string): string => title.replace(/\s+/g, ' ').trim();

export function renameHeading(markdown: string, id: string, title: string): HeadingEdit {
  const heading = readHeadings(markdown).find((each) => each.id === id);
  if (!heading || oneLine(title) === '') return { markdown, id };
  const ending = /\r?\n$/.exec(markdown.slice(heading.start, heading.bodyStart))?.[0] ?? '';
  return { markdown: `${markdown.slice(0, heading.start)}${'#'.repeat(heading.level)} ${oneLine(title)}${ending}${markdown.slice(heading.bodyStart)}`, id };
}
/** 본문이 빈 제목을 만든다 */
export function addHeading(markdown: string, title: string, { to, where }: HeadingMove): HeadingEdit {
  const headings = readHeadings(markdown);
  const target = headings.find((heading) => heading.id === to);
  const level = target ? clamp(where === 'inside' ? target.level + 1 : target.level) : headings.length > 0 ? Math.max(2, Math.min(...headings.map((heading) => heading.level))) : 2;
  const at = !target ? markdown.length : where === 'before' ? target.start : target.end;
  const line = newline(markdown);
  const next = join(markdown.slice(0, at), `${'#'.repeat(level)} ${oneLine(title)}${line}`, markdown.slice(at), line);
  return { markdown: next.markdown, id: idAt(next.markdown, next.at) };
}
/** 본문과 아래 제목까지 지운다 */
export function removeHeading(markdown: string, id: string): HeadingEdit {
  const heading = readHeadings(markdown).find((each) => each.id === id);
  return heading ? { markdown: markdown.slice(0, heading.start) + markdown.slice(heading.end), id: null } : { markdown, id };
}
