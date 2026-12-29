import type { DocumentLocation } from './services';

/** 다른 문서를 가리키는 노드의 속성 */
export interface DocumentLink extends DocumentLocation {
  /** 링크에 보일 글자 */
  label?: string | null;
}

/** 입력할 때 쓰는 줄임말 `[[문서#제목|글자]]`의 안쪽을 읽는다. 저장 표기는 아니다 */
export function parseTypedLink(inner: string): DocumentLink {
  const [, target, heading, label] = /^([^#|]*)(?:#([^|]*))?(?:\|(.*))?$/.exec(inner)!;
  return { target: target.trim(), heading: heading || null, label: label || null };
}

/** `[[문서#제목|글자]]`. 이 모양으로 적을 수 없는 이름이면 null */
export function writeTypedLink(link: DocumentLink): string | null {
  const { target, heading, label } = link;
  const inner = `${target}${heading ? `#${heading}` : ''}${label ? `|${label}` : ''}`;
  const read = parseTypedLink(inner);
  const isSame = !/[[\]\n]/.test(inner) && read.target === target && (read.heading ?? '') === (heading ?? '') && (read.label ?? '') === (label ?? '');
  return isSame && inner ? `[[${inner}]]` : null;
}

/** 파일에 `[[ ]]`로 적힌 링크를 읽는다. 다시 적으면 달라지는 것(`[[ 가 ]]`)은 글자로 둔다 */
export function readTypedLink(inner: string): DocumentLink | null {
  const link = parseTypedLink(inner);
  return writeTypedLink(link) === `[[${inner}]]` ? link : null;
}

/** 화면에 보일 글자 */
export const linkText = ({ target, heading, label }: DocumentLink): string => label || [target, heading].filter(Boolean).join(' > ');
