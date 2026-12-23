import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const TOKENS_CSS = readFileSync(join(ROOT, '..', 'design-kit', 'src', 'tokens', 'tokens.css'), 'utf8');
const DEFINED_TOKENS = new Set(Array.from(TOKENS_CSS.matchAll(/--dd-[a-z0-9-]+(?=\s*:)/g), (m) => m[0]));

const STYLE_CSS = readFileSync(join(ROOT, 'dev', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('local-store dev styles token rules', () => {
  it('uses only design-kit --dd-* tokens with no hardcoded colors or raw font families', () => {
    expect(STYLE_CSS).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(STYLE_CSS).not.toMatch(/\brgba?\s*\(/);
    expect(STYLE_CSS).not.toMatch(/\bhsla?\s*\(/);
    for (const match of STYLE_CSS.matchAll(/font-family\s*:([^;]+);/g)) {
      expect(match[1].trim()).toMatch(/^var\(--dd-/);
    }
    for (const match of STYLE_CSS.matchAll(/var\(\s*(--dd-[a-z0-9-]+)/g)) {
      expect(DEFINED_TOKENS.has(match[1]), `Undefined token ${match[1]}`).toBe(true);
    }
  });
});
