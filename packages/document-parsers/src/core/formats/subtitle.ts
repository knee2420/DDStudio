import type { ParsedDocument } from '../../contract/types';
import { escapeText, joinBlocks, type Block } from '../markdown';

const TIMECODE = /^(\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}\s+-->\s+/;

/** SRT / WebVTT 자막 파일을 타임스탬프 목록 Markdown으로 읽는다 */
export function parseSubtitle(bytes: Uint8Array): ParsedDocument {
  const raw = new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const chunks = raw.split(/\n{2,}/);
  const blocks: Block[] = [];
  for (const chunk of chunks) {
    const lines = chunk.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0 || /^WEBVTT\b/i.test(lines[0]!) || /^(?:NOTE|STYLE|REGION)\b/.test(lines[0]!)) continue;
    const timeIdx = lines.findIndex((line) => TIMECODE.test(line));
    if (timeIdx === -1) continue;
    const start = lines[timeIdx]!.split('-->')[0]!.trim().replace(',', '.');
    const text = lines
      .slice(timeIdx + 1)
      .map((line) => escapeText(line.replace(/<[^>]+>/g, '').trim()))
      .filter(Boolean)
      .join(' ');
    if (text) blocks.push({ text: `- **${start}** ${text}`, isItem: true });
  }
  return { title: null, author: null, parts: [{ name: null, markdown: joinBlocks(blocks) }] };
}
