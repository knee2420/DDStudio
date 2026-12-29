const MAX_TITLE = 48;
const bare = (line: string): string => line.replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)/, '').trim();
const linesOf = (text: string): string[] => text.split('\n').map(bare).filter(Boolean);

/** 첫 줄 아래에 나머지 줄을 단다 */
export const toBullets = (text: string): string => linesOf(text).map((line, index) => `${index === 0 ? '' : '  '}- ${line}`).join('\n');

/** 첫 줄을 제목으로. 한 줄뿐이면 그 줄이 본문도 된다 */
export function toSection(text: string): string {
  const [first = ''] = text.trim().split('\n');
  const rest = text.trim().slice(first.length).trim();
  const title = bare(first);
  return `## ${title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title}\n\n${rest || title}`;
}
