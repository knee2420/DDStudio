/** 문서 맨 앞의 `---` 블록과 본문을 나눈다. 뜻은 contrib/frontmatter가 읽는다 */
export function splitFrontmatter(markdown: string): { frontmatter: string; body: string } {
  const frontmatter = /^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n+|$)/.exec(markdown)?.[0] ?? '';
  return { frontmatter, body: markdown.slice(frontmatter.length) };
}
