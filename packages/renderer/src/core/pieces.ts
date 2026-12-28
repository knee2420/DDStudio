import type { Region } from '../contract/region';

/** 쪽의 글 한 줄. 처음과 끝은 쪽의 글 안에서의 자리 */
export interface TextLine {
  start: number;
  end: number;
  region: Region;
}
export interface TextPiece {
  kind: 'sentence' | 'heading' | 'cell';
  start: number;
  end: number;
}

const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });
/** 「1.」이나 「가.」처럼 번호만 있는 것은 뒤의 글과 한 문장이다 */
const NUMBER_ONLY = /^\s*[(\[]?[\p{L}\d]{1,3}[.)\]]\s*$/u;
const CELL_LENGTH = 40;

const middle = (values: readonly number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
const sameRow = (a: Region, b: Region) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > Math.min(a.height, b.height) * 0.6;
const besides = (a: Region, b: Region) => a.x + a.width <= b.x || b.x + b.width <= a.x;

/** 줄들을 문장, 제목, 표의 칸으로 나눈다. 글자 크기와 줄 사이로 문단을 가른다 */
export function splitPieces(text: string, lines: readonly TextLine[]): TextPiece[] {
  const shown = lines.filter((line) => text.slice(line.start, line.end).trim() !== '');
  const isCell = shown.map((line) => line.end - line.start <= CELL_LENGTH && shown.some((other) => other !== line && other.end - other.start <= CELL_LENGTH && sameRow(line.region, other.region) && besides(line.region, other.region)));
  const body = middle(shown.flatMap((line) => Array<number>(Math.ceil((line.end - line.start) / 10)).fill(line.region.height)));

  const pieces: TextPiece[] = [];
  for (let at = 0; at < shown.length; ) {
    const first = shown[at]!;
    if (isCell[at]) {
      pieces.push({ kind: 'cell', start: first.start, end: first.end });
      at += 1;
      continue;
    }
    let to = at;
    while (to + 1 < shown.length && !isCell[to + 1] && continues(shown[to]!.region, shown[to + 1]!.region)) to += 1;
    const paragraph = { start: first.start, end: shown[to]!.end };
    if (to - at <= 1 && first.region.height > body * 1.15 && paragraph.end - paragraph.start <= 120) pieces.push({ kind: 'heading', ...paragraph });
    else pieces.push(...splitSentences(text, paragraph));
    at = to + 1;
  }
  return pieces;
}

/** 다음 줄이 같은 문단인지. 바로 아래이고 글자 크기가 비슷하면 같다 */
function continues(line: Region, next: Region): boolean {
  const gap = next.y - (line.y + line.height);
  const ratio = next.height / line.height;
  return ratio > 0.82 && ratio < 1.22 && gap > -line.height * 0.5 && gap < line.height * 0.9 && !besides(line, next);
}

function splitSentences(text: string, { start, end }: { start: number; end: number }): TextPiece[] {
  // 줄바꿈에서 문장이 끝난 것으로 치지 않게 한다. 글자 수는 그대로다
  const flat = text.slice(start, end).replace(/[\r\n]/g, ' ');
  const pieces: TextPiece[] = [];
  let from = 0;
  for (const { segment, index } of sentences.segment(flat)) {
    if (NUMBER_ONLY.test(flat.slice(from, index + segment.length)) && index + segment.length < flat.length) continue;
    const own = flat.slice(from, index + segment.length);
    const lead = own.length - own.trimStart().length;
    if (own.trim()) pieces.push({ kind: 'sentence', start: start + from + lead, end: start + from + lead + own.trim().length });
    from = index + segment.length;
  }
  return pieces;
}
