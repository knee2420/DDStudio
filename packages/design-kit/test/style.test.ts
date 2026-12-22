import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const TOKENS_CSS = readFileSync(join(ROOT, 'src', 'tokens', 'tokens.css'), 'utf8');

function walkCss(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkCss(full));
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      files.push(full);
    }
  }
  return files;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const DEFINED_TOKENS = new Set(
  Array.from(TOKENS_CSS.matchAll(/--dd-[a-z0-9-]+(?=\s*:)/g), (m) => m[0]),
);

const COMPONENT_CSS = [...walkCss(join(ROOT, 'src', 'core')), join(ROOT, 'src', 'tokens', 'base.css'), join(ROOT, 'dev', 'styles.css')];

describe('design-kit token & style rules', () => {
  it('excludes prose and editor-domain tokens from design-kit', () => {
    for (const token of DEFINED_TOKENS) {
      expect(token).not.toMatch(/callout|marker|cell|hljs|prose/);
    }
  });

  for (const file of COMPONENT_CSS) {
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

    it(`${rel} only references defined --dd-* tokens`, () => {
      for (const match of css.matchAll(/var\(\s*(--dd-[a-z0-9-]+)/g)) {
        expect(DEFINED_TOKENS.has(match[1]), `Undefined token ${match[1]} in ${rel}`).toBe(true);
      }
    });
  }
});
