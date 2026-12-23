import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';

const root = join(import.meta.dirname, '..');

it('headless는 화면을 모른다', async () => {
  for (const source of ['react', '@assistant-ui/react', '../ui/context']) {
    expect(await probeBoundaries(root, 'src/headless/probe.ts', `import '${source}';`), source).toHaveLength(1);
  }
  expect(await probeBoundaries(root, 'src/ui/probe.ts', "import 'react'; import '../headless/types';")).toEqual([]);
});

it('디자인 토큰만 쓴다', () => {
  expect(findCssViolations(join(root, 'src/ui/agentUi.css'))).toEqual([]);
  expect(findCssViolations(join(root, 'dev/dev.css'))).toEqual([]);
});

it('두 언어의 문구가 빠짐없다', () => {
  expect(Object.keys(en)).toEqual(Object.keys(ko));
  expect(Object.values({ ...en }).concat(Object.values(ko)).every(Boolean)).toBe(true);
});
