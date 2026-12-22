import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const srcDir = fileURLToPath(new URL('../src', import.meta.url));
const tokenFiles = [join(srcDir, 'tokens', 'base.css'), join(srcDir, 'tokens', 'document.css')];
const presetDir = join(srcDir, 'presets');

const allTokenSource = tokenFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
const definedTokens = new Set([...allTokenSource.matchAll(/(--dd-[\w-]+)\s*:/g)].map((match) => match[1]));

function collectConsumerCss(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === join(srcDir, 'tokens') || full === presetDir) continue;
      results.push(...collectConsumerCss(full));
    } else if (entry.name.endsWith('.css')) {
      results.push(full);
    }
  }
  return results.sort();
}

const consumerCssFiles = collectConsumerCss(srcDir);

const HARDCODED =
  /#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(|(?<!-)\b(?:white|black)\b(?!-)|monospace|sans-serif/gi;

describe('디자인 토큰 단일 원천 검사 (tokens / presets 분리)', () => {
  test('base.css와 document.css는 모두 라이트(:root)와 다크([data-theme=dark]) 블록이 있다', () => {
    for (const file of tokenFiles) {
      const css = readFileSync(file, 'utf8');
      expect(css).toContain(':root');
      expect(css).toContain("[data-theme='dark']");
    }
    expect(definedTokens.size).toBeGreaterThan(45);
  });

  test('presets/*.css는 모두 [data-kit=...] 선택자로 토큰만 덮어쓴다', () => {
    const presets = readdirSync(presetDir).filter((name) => name.endsWith('.css'));
    expect(presets.sort()).toEqual(['compact.css', 'default.css', 'editorial.css']);
    for (const name of presets) {
      const css = readFileSync(join(presetDir, name), 'utf8');
      const kit = name.replace('.css', '');
      expect(css).toContain(`[data-kit='${kit}']`);
    }
  });

  test('토큰 소비 CSS 파일이 12개 이상 있다 (prose + core 11개 조각)', () => {
    expect(consumerCssFiles.length).toBeGreaterThanOrEqual(12);
  });

  for (const fullPath of consumerCssFiles) {
    const label = relative(srcDir, fullPath).replaceAll('\\', '/');
    const css = readFileSync(fullPath, 'utf8');

    test(`${label}에는 색과 글꼴을 직접 적지 않는다`, () => {
      expect(css.length).toBeGreaterThan(0);
      expect(css.match(HARDCODED) ?? []).toEqual([]);
    });

    test(`${label}가 쓰는 --dd-* 토큰은 모두 tokens/*.css에 정의되어 있다`, () => {
      const localVars = new Set(['--dd-font', '--dd-callout', '--dd-marker']);
      const used = [...new Set(css.match(/(?<=var\()--dd-[\w-]+/g) ?? [])];
      const missing = used.filter((name) => !localVars.has(name) && !definedTokens.has(name));
      expect(missing).toEqual([]);
    });
  }
});
