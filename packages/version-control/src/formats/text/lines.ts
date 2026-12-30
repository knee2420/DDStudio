import type { TextBlock } from './types';

/** 줄바꿈까지 그대로 가진 줄 */
export interface RawLine {
  text: string;
  end: string;
}

/** 글 한 덩어리와 그 뒤의 빈 줄 */
export interface RawBlock extends TextBlock {
  lines: RawLine[];
  gap: RawLine[];
}

export function splitLines(text: string): RawLine[] {
  return Array.from(text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g), (match) => ({ text: match[1]!, end: match[2]! })).filter((line) => line.text !== '' || line.end !== '');
}

export type BlockLook = Pick<TextBlock, 'kind' | 'label' | 'title' | 'role' | 'part'>;

export function makeBlock(look: BlockLook, lines: RawLine[], startLine: number, gap: RawLine[] = []): RawBlock {
  return { ...look, lines, gap, startLine, endLine: startLine + lines.length - 1, text: lines.map((line) => line.text).join('\n') };
}
