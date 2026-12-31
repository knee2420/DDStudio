import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';
import { createVersionControl, resolveConflict } from '../src/index';
import { files, memoryHost } from './helpers';

const root = join(import.meta.dirname, '..');

it('충돌에서 덮어쓰기로 하면 지금 내용을 확인하고 덮는다', async () => {
  const vc = createVersionControl();
  const cases: Array<{ now: Record<string, string>; after: Record<string, string> }> = [
    { now: { 'b.md': '옮긴 글', 'a.md': '새로 생긴 글' }, after: { 'a.md': '옮긴 글' } },
    { now: {}, after: { 'a.md': '옮긴 글' } },
  ];
  for (const { now, after } of cases) {
    const { host, contents } = memoryHost(now);
    const { conflicts } = await vc.prepare(host, [{ type: 'move', from: 'b.md', to: 'a.md', content: '옮긴 글', expected: '옮긴 글' }]);
    expect(resolveConflict(conflicts[0]!, 'keep')).toEqual([]);
    expect(await vc.apply(host, resolveConflict(conflicts[0]!, 'overwrite'))).toMatchObject({ ok: true });
    expect(contents()).toEqual(after);
  }
  const { host, contents } = memoryHost({ 'new.md': '사람이 고친 새 글' });
  const session = vc.review([], files({ 'new.md': '새 글' }));
  session.decideAll('rejected');
  const { conflicts } = await vc.prepare(host, session.operations());
  await vc.apply(host, resolveConflict(conflicts[0]!, 'overwrite'));
  expect(contents()).toEqual({});
});

it('흐름은 형식을 모르고, 형식끼리도 서로 모르고, 라이브러리는 adapter만 안다', async () => {
  const blocked = async (from: string, sources: string[]) => {
    for (const source of sources) expect(await probeBoundaries(root, `src/${from}/probe.ts`, `import '${source}';`), `${from} → ${source}`).toHaveLength(1);
  };
  await blocked('review', ['../formats/json/index', 'diff', 'yaml', 'react', '../adapter/tools', '../ui/messages']);
  await blocked('apply', ['../formats/json/index', 'node:fs']);
  await blocked('checkpoints', ['../formats/json/index', '../apply/merge']);
  await blocked('formats/json', ['../text/compare', '../../review/registry', 'yaml', 'react']);
  await blocked('ui', ['diff', 'node:fs', '../adapter/tools']);
});

it('디자인 토큰만 쓰고 두 언어의 문구가 빠짐없다', () => {
  expect(findCssViolations(join(root, 'src/ui/review.css'))).toEqual([]);
  expect(Object.keys(en).sort()).toEqual(Object.keys(ko).sort());
  const names = (messages: Record<string, string>) => Object.entries(messages).map(([key, text]) => [key, (text.match(/\{\w+\}/g) ?? []).sort()]).sort();
  expect(names(en)).toEqual(names(ko));
});
