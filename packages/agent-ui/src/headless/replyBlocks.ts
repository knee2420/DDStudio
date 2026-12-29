/** `index`번째 제목부터, 같거나 더 큰 제목이 나오기 전까지의 글 */
export function sectionOf(markdown: string, index: number): string {
  const lines = markdown.split('\n');
  const headings: { line: number; level: number }[] = [];
  let fence: string | null = null;
  lines.forEach((text, line) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    if (fence !== null) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && text.trim() === mark) fence = null;
      return;
    }
    if (mark) fence = mark;
    else {
      const level = /^ {0,3}(#{1,6})\s/.exec(text)?.[1]?.length;
      if (level) headings.push({ line, level });
    }
  });
  const from = headings[index];
  if (!from) return '';
  const to = headings.slice(index + 1).find(({ level }) => level <= from.level);
  return lines.slice(from.line, to?.line).join('\n').trim();
}
