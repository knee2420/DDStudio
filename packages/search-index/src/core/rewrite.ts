import type { Extractor, LinkRewrite } from '../contract/types';

const encode = (target: string) => target.replace(/[%\s()#<>]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);

/** `[글](주소)`의 주소에는 빈칸과 괄호를 그대로 적지 못한다. 전부 바꿔 적던 주소는 전부 바꾼다 */
function fit(next: string, was: string, before: string): string {
  if (before !== '(') return next;
  return /%[\da-f]{2}/i.test(was) ? encodeURI(next).replace(/[()#]/g, encode) : encode(next);
}

/** 지금 글에서 링크를 다시 찾아 고친다. 계획한 뒤에 글이 바뀌었어도 엉뚱한 자리를 고치지 않는다 */
export function rewriteLinks(text: string, extract: Extractor, replace: LinkRewrite['replace']): { text: string; count: number } {
  let out = '';
  let at = 0;
  let count = 0;
  for (const { target, start, end } of extract(text).links) {
    const next = replace.get(target);
    if (next === undefined || start < at) continue;
    out += text.slice(at, start) + fit(next, target, text[start - 1] ?? '');
    at = end;
    count += 1;
  }
  return { text: out + text.slice(at), count };
}
