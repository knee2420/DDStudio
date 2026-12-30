import type { CitationAuthor } from '../contract/types';

const HANGUL = /^[가-힣]{2,5}$/;
const CJK = /[\u3040-\u30ff\u3400-\u9fff가-힣]/;
/** 두 글자 성. 드물어서 이것만 따로 본다 */
const LONG_FAMILY = /^(남궁|황보|제갈|사공|선우|서문|독고)/;

/** 한글이나 한자로 된 이름. 성과 이름을 붙여 쓴다 */
export const isEastern = ({ family }: CitationAuthor): boolean => CJK.test(family);

/** 「Ada Lovelace」, 「Lovelace, Ada」, 「배재훈」 */
export function parseName(text: string): CitationAuthor {
  const name = text.trim().replace(/\s+/g, ' ');
  if (HANGUL.test(name)) {
    const length = LONG_FAMILY.test(name) && name.length > 2 ? 2 : 1;
    return { family: name.slice(0, length), given: name.slice(length) };
  }
  if (name.includes(',')) {
    const [family, ...given] = name.split(',');
    return { family: family!.trim(), given: given.join(',').trim() };
  }
  const at = CJK.test(name) ? -1 : name.lastIndexOf(' ');
  return at < 0 ? { family: name, given: '' } : { family: name.slice(at + 1), given: name.slice(0, at) };
}
/** 사람이 한 줄에 적은 여럿. 「;」나 「and」로 나누고, 없으면 쉼표를 본다 */
export function parseNames(text: string): CitationAuthor[] {
  const parts = text.split(/\s*;\s*|\s+and\s+|\s*&\s*/i).filter((part) => part.trim() !== '');
  const split = parts.flatMap((part) => {
    const names = part.split(/\s*,\s*/).filter(Boolean);
    // 「Lovelace, Ada」 하나와 「배재훈, 김철수」 여럿을 가른다
    return names.length > 1 && (names.every((name) => CJK.test(name)) || names.every((name) => name.includes(' '))) ? names : [part];
  });
  return split.map(parseName);
}

export const initials = (given: string): string => given.split(/[\s-]+/).filter(Boolean).map((part) => `${part[0]!.toUpperCase()}.`).join(' ');
/** 한글 이름은 성만 적으면 누군지 알 수 없어 다 적는다 */
export const shortName = (author: CitationAuthor): string => (isEastern(author) ? author.family + author.given : author.family);
export const familyFirst = (author: CitationAuthor, given = author.given): string => (isEastern(author) ? author.family + author.given : given ? `${author.family}, ${given}` : author.family);
export const givenFirst = (author: CitationAuthor, given = author.given): string => (isEastern(author) ? author.family + author.given : given ? `${given} ${author.family}` : author.family);
