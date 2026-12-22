import { expect, test } from 'vitest';
import style from '../src/style.css?raw';
import { CELL_COLORS } from '../src/index';

test('색과 글꼴은 토큰 묶음(:root)에만 적는다', () => {
  const rules = style.slice(style.indexOf('\n}\n'));
  const written = /#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(|(?<!-)\b(?:white|black)\b(?!-)|monospace|sans-serif/gi;
  expect(rules.match(written) ?? []).toEqual([]);
});

test('쓰는 토큰은 모두 토큰 묶음에 있다', () => {
  // 앱이 정할 때만 있는 것(--dd-font), 종류마다 규칙이 정하는 것, 요소마다 화면이 정하는 것
  const local = ['--dd-font', '--dd-callout', '--dd-marker', '--dd-marker-target', '--dd-marker-before'];
  const root = style.slice(0, style.indexOf('\n}\n'));
  const used = [...new Set(style.match(/(?<=var\()--dd-[\w-]+/g))];
  expect(used.filter((name) => !local.includes(name) && !root.includes(`${name}:`))).toEqual([]);
});

test('셀 색 이름마다 토큰이 있다', () => {
  for (const name of CELL_COLORS) expect(style).toContain(`--dd-cell-${name}:`);
});
