function count(items: Iterable<string>): Map<string, number> {
  const found = new Map<string, number>();
  for (const item of items) found.set(item, (found.get(item) ?? 0) + 1);
  return found;
}

function* pairsOfLetters(text: string): Generator<string> {
  const letters = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < letters.length - 1; i += 1) yield letters.slice(i, i + 2);
}

/** 얼마나 비슷한지 0~1. 긴 글은 줄로, 짧은 글은 두 글자씩 견준다 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const linesA = a.split(/\r?\n/);
  const linesB = b.split(/\r?\n/);
  const byLine = Math.min(linesA.length, linesB.length) >= 12;
  const left = count(byLine ? linesA : pairsOfLetters(a));
  const right = count(byLine ? linesB : pairsOfLetters(b));
  let shared = 0;
  let total = 0;
  for (const [item, n] of left) {
    shared += Math.min(n, right.get(item) ?? 0);
    total += n;
  }
  for (const n of right.values()) total += n;
  return total === 0 ? 0 : (2 * shared) / total;
}
