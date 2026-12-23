import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const TOKENS_CSS = join(import.meta.dirname, '..', '..', 'design-kit', 'src', 'tokens', 'tokens.css');

/** design-kit 토큰만 쓰는지 검사해 어긴 곳을 돌려준다. 비어 있으면 통과. */
export function findCssViolations(cssFile: string): string[] {
  const defined = new Set(Array.from(readFileSync(TOKENS_CSS, 'utf8').matchAll(/--dd-[a-z0-9-]+(?=\s*:)/g), (m) => m[0]));
  const css = readFileSync(cssFile, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  for (const [color] of css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\s*\(/g)) found.push(`직접 적은 색: ${color}`);
  for (const [, font] of css.matchAll(/font-family\s*:([^;]+);/g)) {
    if (!font!.trim().startsWith('var(--dd-')) found.push(`직접 적은 글꼴: ${font!.trim()}`);
  }
  for (const [, token] of css.matchAll(/var\(\s*(--dd-[a-z0-9-]+)/g)) {
    if (!defined.has(token!)) found.push(`없는 토큰: ${token}`);
  }
  return found;
}
