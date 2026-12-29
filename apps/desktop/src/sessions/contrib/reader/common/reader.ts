import { Anchor, SourceId, type Piece } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineRecords } from '../../../../platform/storage/common/records';

/** 요약의 한 줄. 어느 자리를 보고 썼는지 늘 함께 있다 */
export const SummaryLine = z.object({ text: z.string(), anchor: Anchor, quote: z.string() });
export type SummaryLine = z.infer<typeof SummaryLine>;
export const SourceSummary = z.object({
  sourceId: SourceId,
  sections: z.array(z.object({ title: z.string(), lines: z.array(SummaryLine) })),
  /** 길어서 앞부분만 읽었으면 읽은 만큼. 0에서 1 */
  coverage: z.number(),
  createdAt: z.number(),
});
export type SourceSummary = z.infer<typeof SourceSummary>;
export const SummaryRecords = defineRecords('summaries', SourceSummary);

export const READER_VIEW = 'reader';
export const SummarizeSource = defineCommand('reader.summarize');

const MAX_CHARS = 24_000;
export const SUMMARY_INSTRUCTION = [
  '자료를 읽고 요약한다. 글에는 [번호]가 붙어 있다.',
  '답은 아래 모양의 줄만 쓴다. 다른 말은 쓰지 않는다.',
  '# 핵심',
  '- 자료가 말하는 것 한 줄 [번호]',
  '# 절의 이름',
  '- 요약한 줄 [번호]',
  '줄마다 그 말이 적힌 글의 번호를 꼭 하나 붙인다. 자료에 없는 말은 쓰지 않는다. 한국어로 쓴다.',
].join('\n');

/** 번호를 붙인 자료의 글 */
export function summaryPrompt(title: string, pieces: readonly Piece[]): { prompt: string; coverage: number } {
  const lines: string[] = [];
  let size = 0;
  let read = 0;
  for (const [index, { text }] of pieces.entries()) {
    const line = `[${index + 1}] ${text}`;
    if (size + line.length > MAX_CHARS) break;
    lines.push(line);
    size += line.length;
    read += 1;
  }
  return { prompt: `<자료 제목="${title}">\n${lines.join('\n')}\n</자료>`, coverage: pieces.length === 0 ? 0 : read / pieces.length };
}

/** 번호가 없거나 없는 번호를 댄 줄은 버린다. 근거를 보일 수 없는 말은 싣지 않는다 */
export function readSummary(answer: string, pieces: readonly Piece[]): SourceSummary['sections'] {
  const sections: SourceSummary['sections'] = [];
  for (const line of answer.split('\n')) {
    const title = /^#+\s+(.+)/.exec(line)?.[1];
    if (title) {
      sections.push({ title: title.trim(), lines: [] });
      continue;
    }
    const found = /^\s*[-*•]\s+(.+?)\s*\[(\d+)\]\s*\.?\s*$/.exec(line);
    const piece = found && pieces[Number(found[2]) - 1];
    if (!found || !piece) continue;
    if (sections.length === 0) sections.push({ title: '핵심', lines: [] });
    sections.at(-1)!.lines.push({ text: found[1]!, anchor: piece.anchor, quote: piece.text });
  }
  return sections.filter(({ lines }) => lines.length > 0);
}

const CAPTION = /^(그림|표|도표|사진|Figure|Fig\.|Table)\s*[\dA-Z]+([.\-–]\d+)*/i;
/** 「그림 1」, 「표 2」처럼 이름이 붙은 것. 같은 이름은 처음 것만 */
export function findFigures(pieces: readonly Piece[]): { label: string; piece: Piece }[] {
  const found = new Map<string, Piece>();
  for (const piece of pieces) {
    const label = CAPTION.exec(piece.text.trim())?.[0];
    if (label && !found.has(label)) found.set(label, piece);
  }
  return [...found].map(([label, piece]) => ({ label, piece }));
}
export const pageOf = (anchor: Anchor | null): number | null => (anchor?.kind === 'page' ? (anchor.parts[0]?.page ?? null) : null);
