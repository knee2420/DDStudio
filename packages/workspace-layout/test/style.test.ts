import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const TOKENS_CSS = readFileSync(join(ROOT, '..', 'design-kit', 'src', 'tokens', 'tokens.css'), 'utf8');

const DEFINED_TOKENS = new Set(
  Array.from(TOKENS_CSS.matchAll(/--dd-[a-z0-9-]+(?=\s*:)/g), (m) => m[0]),
);

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const BROWSER_CSS = readdirSync(join(ROOT, 'src', 'browser'))
  .filter((f) => f.endsWith('.css'))
  .map((f) => join(ROOT, 'src', 'browser', f));

const CSS_FILES = [...BROWSER_CSS, join(ROOT, 'dev', 'styles.css')];

describe('workspace-layout CSS token rules', () => {
  for (const file of CSS_FILES) {
    const rel = file.slice(ROOT.length + 1).replace(/\\/g, '/');
    const css = stripComments(readFileSync(file, 'utf8'));

    it(`${rel} has no hardcoded colors or raw font families`, () => {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/\brgba?\s*\(/);
      expect(css).not.toMatch(/\bhsla?\s*\(/);
      for (const match of css.matchAll(/font-family\s*:([^;]+);/g)) {
        expect(match[1].trim()).toMatch(/^var\(--dd-/);
      }
    });

    it(`${rel} only references defined design-kit --dd-* tokens`, () => {
      for (const match of css.matchAll(/var\(\s*(--dd-[a-z0-9-]+)/g)) {
        expect(DEFINED_TOKENS.has(match[1]), `Undefined token ${match[1]} in ${rel}`).toBe(true);
      }
    });
  }
});
