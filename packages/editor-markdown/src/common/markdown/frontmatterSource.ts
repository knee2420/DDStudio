import { Extension } from '@tiptap/core';

/** 문서 맨 앞의 `---` 블록과 본문을 나눈다. 뜻은 contrib/frontmatter가 읽는다 */
export function splitFrontmatter(markdown: string): { frontmatter: string; body: string } {
  const frontmatter = /^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n+|$)/.exec(markdown)?.[0] ?? '';
  return { frontmatter, body: markdown.slice(frontmatter.length) };
}

/** frontmatter 원문을 문서 속성으로 들고 있는다. 본문에 없으므로 전체를 지워도 남고, 되돌리기는 함께 된다 */
export const FrontmatterSource = Extension.create({
  name: 'frontmatterSource',
  addGlobalAttributes: () => [
    { types: ['doc'], attributes: { frontmatter: { default: '', rendered: false } } },
  ],
});
