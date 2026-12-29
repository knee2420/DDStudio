import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { fontToCss, LOOK_AMOUNTS } from '../../src/workbench/contrib/editorLook/common/editorLook';

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');

it('설정의 처음 값은 편집기 CSS의 기본값과 같다', () => {
  const tokens = read('../../packages/editor-blocknote/src/browser/tokens.css');
  const page = read('src/editor/browser/documentView.css');
  for (const { setting, variable, toCss } of LOOK_AMOUNTS) {
    const written = variable.startsWith('--dd-') ? new RegExp(`${variable}: ([^;]+);`).exec(tokens)?.[1] : new RegExp(`var\\(${variable}, ([^)]+)\\)`).exec(page)?.[1];
    expect(written, setting.title).toBe(toCss(setting.initial));
  }
});

it('범위를 벗어난 값은 받지 않는다', () => {
  for (const { setting, range } of LOOK_AMOUNTS) {
    expect(setting.schema.safeParse(range.max).success).toBe(true);
    expect(setting.schema.safeParse(range.max + 1).success).toBe(false);
  }
});

it('글꼴 이름의 따옴표가 CSS를 깨지 않는다', () => {
  expect(fontToCss('LG "Smart" UI', 'serif')).toBe('"LG Smart UI", serif');
});
