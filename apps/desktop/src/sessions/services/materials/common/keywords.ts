const COMMON = new Set(['그리고', '그래서', '하지만', '이것', '그것', '있는', '없는', '있나요', '해줘', '찾아줘', '알려줘', '대한', '위한', '근거', '자료', '문장', '이거', '여기', 'the', 'and', 'for', 'with', 'that', 'this']);
/** 낱말 끝의 조사. 긴 것부터 */
const PARTICLES = /(으로부터|에서는|에게서|이라는|으로|에서|에게|부터|까지|처럼|보다|이나|라는|하는|했다|은|는|이|가|을|를|의|에|와|과|도|로)$/;

/** 물음에서 찾을 말. 조사를 떼고, 긴 것부터 */
export function keywordsOf(question: string, max = 6): string[] {
  const words = question.split(/[^\p{L}\p{N}]+/u).map((word) => (/[가-힣]{3,}$/.test(word) ? word.replace(PARTICLES, '') : word));
  return [...new Set(words.filter((word) => word.length >= 2 && !COMMON.has(word.toLowerCase())))].sort((a, b) => b.length - a.length).slice(0, max);
}
