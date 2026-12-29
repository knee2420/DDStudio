import type { OutlineItem } from 'contracts';
import { AppError } from '../../../ipc/common/appError';
import type { RawPiece } from '../../common/documentReader';
import type { OpenedFile, OpenFormat } from './format';

const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
/** 제목이 없는 긴 글은 이만큼씩 나눈다 */
const LINES_PER_PAGE = 120;

interface Section {
  title: string | null;
  depth: number;
  lines: { start: number; text: string }[];
}

/** 글과 웹 사본. 쪽이 없으므로 제목마다 한 쪽으로 센다 */
export const openTextFile: OpenFormat = async (bytes) => openText(new TextDecoder('utf-8').decode(bytes));
export function openText(text: string): OpenedFile {
  if (text.includes('\0')) throw new AppError('io_error', '글로 된 파일이 아닙니다');
  const sections = splitSections(text);
  return {
    describe: async () => ({
      title: sections.find((section) => section.title !== null)?.title ?? null,
      author: null,
      pages: sections.length,
      emptyPages: [],
      outline: sections.flatMap(({ title, depth }, index): OutlineItem[] => (title === null ? [] : [{ title, depth, page: index + 1, made: false }])),
    }),
    pieces: async (page) => (sections[page - 1]?.lines ?? []).flatMap(piecesOfLine),
    pageImage: () => Promise.reject(new AppError('invalid', '글로 된 자료는 그림으로 받을 수 없습니다')),
    text: () => text,
    close: async () => undefined,
  };
}

function splitSections(text: string): Section[] {
  const sections: Section[] = [{ title: null, depth: 0, lines: [] }];
  let inCode = false;
  // 웹 사본의 머리말(주소, 가져온 시각)은 글이 아니다
  const header = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text)?.[0].length ?? 0;
  for (const match of text.matchAll(/[^\n]*\n?/g)) {
    if (match[0] === '' || match.index < header) continue;
    const line = match[0].replace(/\r?\n$/, '');
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const heading = inCode ? null : HEADING.exec(line);
    if (heading) sections.push({ title: heading[1]!, depth: line.indexOf(' ') - 1, lines: [] });
    else if (sections.at(-1)!.lines.length >= LINES_PER_PAGE) sections.push({ title: null, depth: 0, lines: [] });
    sections.at(-1)!.lines.push({ start: match.index, text: line });
  }
  const filled = sections.filter((section) => section.lines.some((line) => line.text.trim() !== ''));
  return filled.length > 0 ? filled : sections.slice(0, 1);
}

function piecesOfLine({ start, text }: { start: number; text: string }): RawPiece[] {
  const piece = (kind: RawPiece['kind'], from: number, to: number): RawPiece[] => {
    const own = text.slice(from, to);
    const lead = own.length - own.trimStart().length;
    const shown = own.trim();
    return shown ? [{ kind, text: shown, anchor: { kind: 'text', start: start + from + lead, end: start + from + lead + shown.length } }] : [];
  };
  const heading = HEADING.exec(text);
  if (heading) return piece('heading', text.indexOf(heading[1]!), text.length);
  if (/^\s*\|/.test(text)) return /^[\s|:-]+$/.test(text) ? [] : [...text.matchAll(/[^|]+/g)].flatMap((cell) => piece('cell', cell.index, cell.index + cell[0].length));
  const lead = /^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?/.exec(text)![0].length;
  return [...sentences.segment(text.slice(lead))].flatMap(({ index, segment }) => piece('sentence', lead + index, lead + index + segment.length));
}
