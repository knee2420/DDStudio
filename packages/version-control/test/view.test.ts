import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';
import { diffTools } from '../src/adapter/tools';
import { toSuggestion } from '../src/formats/text/suggestion';
import { diffTables } from '../src/formats/text/tableDiff';
import { createVersionControl, resolveConflict } from '../src/index';
import { files, memoryHost } from './helpers';

const root = join(import.meta.dirname, '..');
const suggest = (before: string, after: string) => toSuggestion(diffTools.inline(before, after));

it('글만 바뀌면 문단 안에 표시하고, 서식이나 링크가 걸리면 표시하지 않는다', () => {
  expect(suggest('목표는 **빠른** 검색이다', '목표는 **빠른** 저장이다')).toBe('목표는 **빠른** {--검색--}{++저장++}이다');
  expect(suggest('- [ ] 문서를 고친다', '- [ ] 문서를 다시 고친다')).toBe('- [ ] 문서를 {++다시 ++}고친다');
  for (const [before, after] of [
    ['목표는 빠른 검색이다', '목표는 **빠른** 검색이다'],
    ['자세한 것은 [[옛 계획]]에 있다', '자세한 것은 [[새 계획]]에 있다'],
    ['설정은 `font size`로 바꾼다', '설정은 `line size`로 바꾼다'],
    ['주소는 https://a.b/c 이다', '주소는 https://a.b/d 이다'],
    ['- [ ] 문서를 고친다', '- [x] 문서를 고친다'],
    ['## 작은 제목이다', '### 작은 제목이다'],
  ]) expect(suggest(before!, after!), after).toBeNull();
});

it('표는 열과 행을 이어 칸마다 견준다', () => {
  const diff = diffTables('| 이름 | 값 | 비고 |\n|---|---|---|\n| 가 | 1 | x |\n| 나 | 2 | y |', '| 이름 | 단위 | 값 |\n|---|---|---|\n| 다 | 개 | 9 |\n| 가 | 원 | 3 |');
  expect(diff.columns).toEqual([{ name: '이름', kind: 'same' }, { name: '단위', kind: 'added' }, { name: '값', kind: 'same' }, { name: '비고', kind: 'removed' }]);
  expect(diff.rows.map((row) => row.kind)).toEqual(['added', 'same', 'removed']);
  expect(diff.rows[1]!.cells).toEqual([{ before: '가', after: '가' }, { after: '원' }, { before: '1', after: '3' }, { before: 'x' }]);
});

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
