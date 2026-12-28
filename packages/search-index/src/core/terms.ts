const WORDS = /[\p{L}\p{N}]+/gu;
const isAscii = (text: string) => /^[\x00-\x7f]*$/.test(text);

/**
 * 찾을 때 쓰는 조각. 두 글자씩 자르므로 조사가 붙거나 띄어쓰지 않은 한글도 걸린다.
 * 영어는 두 글자가 너무 흔해 세 글자 조각도 담는다.
 */
export function termsOf(text: string): string[] {
  const terms = new Set<string>();
  for (const [word] of text.toLowerCase().matchAll(WORDS)) {
    const letters = [...word];
    for (let at = 0; at + 1 < letters.length; at += 1) {
      terms.add(letters[at]! + letters[at + 1]!);
      if (at + 2 >= letters.length) continue;
      const three = letters[at]! + letters[at + 1]! + letters[at + 2]!;
      if (isAscii(three)) terms.add(three);
    }
  }
  return [...terms];
}

const MAX_TERMS = 16;

/** 이 조각이 모두 있어야 text도 있다. 비었으면 색인으로 좁힐 수 없다 */
export function queryTerms(text: string): string[] {
  const all = termsOf(text);
  const long = new Set(all.filter((term) => term.length === 3).flatMap((term) => [term.slice(0, 2), term.slice(1)]));
  return all.filter((term) => !long.has(term)).slice(0, MAX_TERMS);
}
