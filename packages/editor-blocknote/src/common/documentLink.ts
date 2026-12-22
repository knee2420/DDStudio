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

/** 화면에 보일 글자 */
export const linkText = ({ target, heading, label }: DocumentLink): string => label || [target, heading].filter(Boolean).join(' > ');
