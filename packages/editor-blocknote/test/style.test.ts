import { describe, expect, test } from 'vitest';

const styles = import.meta.glob<string>('../src/**/*.css', { query: '?raw', import: 'default', eager: true });
const sources = import.meta.glob<string>('../src/**/browser/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
const TOKENS = '../src/browser/tokens.css';
const tokens = styles[TOKENS];
const rules = Object.entries(styles).filter(([path]) => path !== TOKENS);

describe('CSS는 쓰는 화면 옆에 둔다', () => {
  // 가장 먼저 읽어야 해서 react.ts가 가져온다
  const first = [TOKENS, '../src/browser/shared.css', '../src/browser/theme.css'];
  test.each(Object.keys(styles).filter((path) => !first.includes(path)))('%s', (path) => {
    const [, folder, file] = path.match(/^(.+)\/([^/]+)$/)!;
    const importers = Object.entries(sources).filter(([source, text]) => source.startsWith(`${folder}/`) && text.includes(`import './${file}';`));
    // src/browser/media.css처럼 여러 기능이 함께 쓰는 것은 그 기능들이 가져온다
    const shared = folder === '../src/browser' && Object.values(sources).some((text) => text.includes(`/browser/${file}';`));
    expect(importers.length > 0 || shared).toBe(true);
  });
});

test('색과 글꼴은 tokens.css에만 적는다', () => {
  const written = /#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(|(?<!-)\b(?:white|black)\b(?!-)|monospace|sans-serif/gi;
  expect(rules.flatMap(([path, text]) => (text.match(written) ?? []).map((found) => `${path}: ${found}`))).toEqual([]);
});

test('쓰는 토큰은 모두 tokens.css에 있다', () => {
  // 앱이 정할 때만 있는 것(--dd-font), 종류마다 규칙이 정하는 것, 요소마다 화면이 정하는 것
  const local = ['--dd-font', '--dd-text-font', '--dd-heading-size', '--dd-heading-weight', '--dd-heading-letter-spacing', '--dd-heading-line-height', '--dd-heading-gap', '--dd-callout', '--dd-marker', '--dd-marker-target', '--dd-marker-before'];
  const used = [...new Set(rules.flatMap(([, text]) => text.match(/(?<=var\()--dd-[\w-]+/g) ?? []))];
  expect(used.filter((name) => !local.includes(name) && !tokens.includes(`${name}:`))).toEqual([]);
});
