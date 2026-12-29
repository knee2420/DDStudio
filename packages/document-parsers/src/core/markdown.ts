/** 읽은 글을 Markdown으로 적는다. 글자가 표기로 읽히지 않게 막는다 */

export const escapeText = (text: string): string => text.replace(/[\\`*_[\]<]/g, '\\$&').replace(/^(\s*)(#{1,6}\s|[-+]\s|>|\d+[.)]\s)/, (_, space: string, mark: string) => `${space}\\${mark}`);

/** 링크와 그림의 주소. 빈칸과 괄호가 있으면 `< >`로 감싼다 */
export const addressOf = (address: string): string => (/[\s()<>]/.test(address) ? `<${address.replace(/[<>\n]/g, encodeURIComponent)}>` : address);

/** 글 안에 있는 `보다 하나 더 긴 울타리로 감싼다 */
const fenceFor = (text: string, least: number) => '`'.repeat(Math.max(least, ...[...text.matchAll(/`+/g)].map(([marks]) => marks.length + 1)));
export function codeBlock(text: string, language = ''): string {
  const fence = fenceFor(text, 3);
  return `${fence}${language}\n${text}\n${fence}`;
}
export function codeSpan(text: string): string {
  const fence = fenceFor(text, 1);
  const space = /^`|`$/.test(text) ? ' ' : '';
  return text.trim() ? `${fence}${space}${text.replace(/\s+/g, ' ')}${space}${fence}` : '';
}

/** 서식을 붙인다. 앞뒤 빈칸은 밖에 둔다. 안에 두면 서식으로 읽히지 않는다 */
export function wrap(text: string, mark: string): string {
  const inner = text.trim();
  return inner ? text.replace(inner, () => `${mark}${inner}${mark}`) : text;
}

export function tableOf(rows: readonly (readonly string[])[]): string {
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (width === 0) return '';
  const line = (row: readonly string[]) => `| ${Array.from({ length: width }, (_, index) => (row[index] ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>').trim()).join(' | ')} |`;
  const [head = [], ...body] = rows;
  return [line(head), `|${' --- |'.repeat(width)}`, ...body.map(line)].join('\n');
}

/** 뒤쪽의 빈 줄과 빈 칸을 버린다 */
export function trimRows(rows: readonly (readonly string[])[]): string[][] {
  const filled = rows.map((row) => row.slice(0, row.findLastIndex((cell) => cell.trim() !== '') + 1));
  return filled.slice(0, filled.findLastIndex((row) => row.length > 0) + 1);
}

/** 목록의 항목끼리는 붙이고 나머지는 한 줄 띄운다 */
export interface Block {
  text: string;
  isItem?: boolean;
}
export const joinBlocks = (blocks: readonly Block[]): string =>
  blocks
    .filter(({ text }) => text.trim() !== '')
    .map(({ text, isItem }, index, all) => `${index === 0 ? '' : isItem && all[index - 1]!.isItem ? '\n' : '\n\n'}${text}`)
    .join('');
