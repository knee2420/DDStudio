export interface QuotePart {
  /** 넘긴 글 목록에서 몇 번째 쪽인지 */
  index: number;
  start: number;
  end: number;
}
export interface QuoteResult {
  /** 찾은 자리마다, 걸친 쪽별 글 범위 */
  matches: QuotePart[][];
  /** 못 찾았을 때 가장 비슷한 자리 */
  closest: QuotePart[] | null;
}

const SAME: Record<string, string> = { '“': '"', '”': '"', '‘': "'", '’': "'", '–': '-', '—': '-', '‐': '-', '‑': '-', '−': '-', '…': '...' };
const SEED = 4;

/** 빈칸을 빼고 비슷한 기호를 하나로 맞춘 글과, 글자마다 원래 자리 */
function squash(text: string): { chars: string; from: number[]; to: number[] } {
  let chars = '';
  const from: number[] = [];
  const to: number[] = [];
  let offset = 0;
  for (const char of text) {
    const end = offset + char.length;
    if (!/[\s\u00ad\u200b\ufffe]/.test(char)) {
      const plain = (SAME[char] ?? char).normalize('NFKC').toLowerCase();
      for (let i = 0; i < plain.length; i += 1) {
        from.push(offset);
        to.push(end);
      }
      chars += plain;
    }
    offset = end;
  }
  return { chars, from, to };
}

/**
 * 인용문을 쪽들의 글에서 찾는다. 줄바꿈·빈칸·따옴표 모양이 달라도 찾고, 다음 쪽으로 이어진 글도 찾는다.
 * 비슷하기만 한 글은 matches에 넣지 않고 closest로만 알려 준다.
 */
export function findQuote(pages: readonly string[], quote: string): QuoteResult {
  const needle = squash(quote).chars;
  if (!needle) return { matches: [], closest: null };
  const squashed = pages.map(squash);
  const starts: number[] = [];
  let all = '';
  for (const page of squashed) {
    starts.push(all.length);
    all += page.chars;
  }
  const partsOf = (start: number, end: number): QuotePart[] =>
    squashed.flatMap((page, index) => {
      const first = Math.max(start - starts[index]!, 0);
      const last = Math.min(end - starts[index]!, page.chars.length);
      return first < last ? [{ index, start: page.from[first]!, end: page.to[last - 1]! }] : [];
    });

  const matches: QuotePart[][] = [];
  for (let at = all.indexOf(needle); at >= 0; at = all.indexOf(needle, at + needle.length)) matches.push(partsOf(at, at + needle.length));
  if (matches.length > 0 || needle.length < SEED * 2) return { matches, closest: null };

  // 짧은 조각들이 가장 많이 모이는 자리를 고른다. 한 칸에 모이도록 자리를 뭉뚱그린다
  const width = Math.max(SEED, Math.round(needle.length / 4));
  const votes = new Map<number, number[]>();
  let seeds = 0;
  for (let i = 0; i + SEED <= needle.length; i += 2) {
    seeds += 1;
    const slots = new Map<number, number>();
    const seed = needle.slice(i, i + SEED);
    for (let at = all.indexOf(seed); at >= 0; at = all.indexOf(seed, at + 1)) slots.set(Math.round((at - i) / width), at - i);
    for (const [slot, offset] of slots) votes.set(slot, [...(votes.get(slot) ?? []), offset]);
  }
  let best: number[] = [];
  for (const offsets of votes.values()) if (offsets.length > best.length) best = offsets;
  if (best.length / seeds < 0.3) return { matches, closest: null };
  // 가장 많은 조각이 가리키는 자리에서 시작하고, 낱말 중간에서 끊기지 않게 넓힌다
  const start = Math.max(0, best.toSorted((a, b) => a - b)[best.length >> 1]!);
  const closest = partsOf(start, Math.min(all.length, start + needle.length));
  const isWord = (text: string, at: number) => at >= 0 && at < text.length && /\S/.test(text[at]!);
  for (const part of closest) {
    const text = pages[part.index]!;
    while (part === closest[0] && isWord(text, part.start - 1)) part.start -= 1;
    while (part === closest.at(-1) && isWord(text, part.end)) part.end += 1;
  }
  return { matches, closest };
}
