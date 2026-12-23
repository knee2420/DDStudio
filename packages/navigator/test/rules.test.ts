import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';

const root = join(import.meta.dirname, '..');

it('core와 adapters는 화면을 모른다', async () => {
  for (const file of ['src/core/probe.ts', 'src/adapters/probe.ts']) {
    for (const source of ['react', '@headless-tree/core', '../ui/messages']) {
      expect(await probeBoundaries(root, file, `import '${source}';`), `${file} → ${source}`).toHaveLength(1);
    }
  }
  expect(await probeBoundaries(root, 'src/ui/probe.ts', "import 'react'; import '../core/types';")).toEqual([]);
});

it('디자인 토큰만 쓴다', () => {
  for (const file of ['src/ui/shared.css', 'src/ui/treeView.css', 'src/ui/palette.css', 'src/ui/searchView.css', 'dev/dev.css']) {
    expect(findCssViolations(join(root, file)), file).toEqual([]);
  }
});

it('두 언어의 문구가 빠짐없다', () => {
  expect(Object.keys(en)).toEqual(Object.keys(ko));
  expect([...Object.values(en), ...Object.values(ko)].every(Boolean)).toBe(true);
});
