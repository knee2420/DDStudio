import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test } from 'vitest';
import { sampleServices } from '../dev/sampleServices';
import { contribViewExtensions, EditorView } from '../src/react';

const selectors = (group: CSSStyleSheet | CSSGroupingRule): string[] =>
  [...group.cssRules].flatMap((rule) => (rule instanceof CSSStyleRule ? [rule.selectorText] : rule instanceof CSSGroupingRule ? selectors(rule) : []));
const all = () => [...document.styleSheets].flatMap(selectors);

test('편집기를 열면 쓰지 않는 수정 제안 규칙만 빠지고 나머지는 그대로다', async () => {
  // 없어야 맞는다고 적은 것은 수정 제안의 규칙이 아니다
  const own = document.head.appendChild(document.createElement('style'));
  own.textContent = '.kept:not(:is(.bn-suggestion-node, .a) *):has(> input) { color: inherit }';
  const kept = selectors(own.sheet!)[0]!;
  const isUnused = (selector: string) => selector !== kept && selector.includes(':has(') && selector.includes('.bn-suggestion-');
  const before = all();
  // BlockNote를 올려 이 수가 달라지면, 새 규칙도 우리가 쓰지 않는 것인지 보고 고친다
  expect(new Set(before.filter(isUnused)).size).toBe(11);

  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  onTestFinished(() => (root.unmount(), container.remove(), own.remove()));
  root.render(<EditorView markdown={'# 제목\n\n| 가 | 나 |\n| --- | --- |\n| 1 | 2 |\n'} extensions={contribViewExtensions(sampleServices())} />);
  await expect.poll(() => container.querySelector('table')).toBeTruthy();
  const after = all();
  const left = new Set(after);
  expect(after.filter(isUnused)).toEqual([]);
  expect(before.filter((selector) => !isUnused(selector) && !left.has(selector))).toEqual([]);
});
