import { describe, expect, it } from 'vitest';
import { addHeading, headingAt, keepIds, markdownToNodes, moveHeading, nodesToMarkdown, readHeadings, removeHeading, renameHeading, shiftHeading, spreadMirror } from '../src/index';

const DOC = '---\ntitle: x\n# 속성\n---\n머리말\n\n# 가\n\n가의 글\n\n## 가1\n\n```md\n# 코드\n```\n\n# 나\n\n| a |\n|---|\n\n## 나1\n끝';
const idOf = (markdown: string, title: string) => readHeadings(markdown).find((heading) => heading.title === title)!.id;
const outline = (markdown: string) => readHeadings(markdown).map(({ level, title }) => `${level}${title}`).join(' ');

it('울타리와 속성 안은 빼고 제목을 읽는다', () => {
  expect(outline(DOC)).toBe('1가 2가1 1나 2나1');
  expect(outline('# C# ##\n#태그\n    # 코드\n#\n')).toBe('1C# 1');
  expect(headingAt(readHeadings(DOC), DOC.indexOf('코드'))?.title).toBe('가1');
  expect(headingAt(readHeadings(DOC), 2)).toBeNull();
});

describe('옮기기', () => {
  it('본문과 아래 제목까지 함께 가고 글자는 그대로다', () => {
    const { markdown, id } = moveHeading(DOC, idOf(DOC, '나'), { to: idOf(DOC, '가'), where: 'before' });
    expect(outline(markdown)).toBe('1나 2나1 1가 2가1');
    expect(markdown).toContain('머리말\n\n# 나\n\n| a |\n|---|\n\n## 나1\n끝\n\n# 가\n\n가의 글');
    expect(markdown).toContain('```md\n# 코드\n```');
    expect(id).toBe(idOf(markdown, '나'));
  });
  it('안으로 옮기면 깊어진다', () => expect(outline(moveHeading(DOC, idOf(DOC, '나'), { to: idOf(DOC, '가1'), where: 'inside' }).markdown)).toBe('1가 2가1 3나 4나1'));
  it('제 아래로는 못 간다', () => expect(moveHeading(DOC, idOf(DOC, '가'), { to: idOf(DOC, '가1'), where: 'inside' }).markdown).toBe(DOC));
  it('제 뒤로 옮기면 그대로다', () => expect(moveHeading('# 가\n\n글\n\n# 나\n', 'h1', { to: 'h0', where: 'after' }).markdown).toBe('# 가\n\n글\n\n# 나\n'));
});

it('깊이는 1에서 6 사이에서만 바뀐다', () => {
  expect(outline(shiftHeading(DOC, idOf(DOC, '가'), 1).markdown)).toBe('2가 3가1 1나 2나1');
  expect(shiftHeading(DOC, idOf(DOC, '가'), -1).markdown).toBe(DOC);
  expect(shiftHeading('##### a\n###### b\n', 'h0', 1).markdown).toBe('##### a\n###### b\n');
});

it('이름을 고치고, 더하고, 지운다. 줄바꿈의 방식을 지킨다', () => {
  expect(renameHeading('# 가\r\n글', 'h0', ' 새\n이름 ').markdown).toBe('# 새 이름\r\n글');
  expect(renameHeading(DOC, 'h0', ' ').markdown).toBe(DOC);
  expect(addHeading('# 가\n글', '새것', { to: 'h0', where: 'inside' })).toEqual({ markdown: '# 가\n글\n\n## 새것\n', id: 'h1' });
  expect(addHeading('', '첫 제목', { to: null, where: 'after' }).markdown).toBe('## 첫 제목\n');
  expect(outline(removeHeading(DOC, idOf(DOC, '가')).markdown)).toBe('1나 2나1');
});

it('고친 뒤에도 같은 제목은 번호가 이어진다', () => {
  let count = 0;
  const createId = () => `n${(count += 1)}`;
  const before = keepIds([], readHeadings('# 가\n# 나\n# 다\n'), createId);
  const moved = keepIds(before, readHeadings('# 다\n# 가\n# 나\n'), createId);
  expect(moved.map(({ id }) => id)).toEqual(['n3', 'n1', 'n2']);
  expect(keepIds(before, readHeadings('# 가\n# 바뀜\n# 다\n# 새것\n'), createId).map(({ id }) => id)).toEqual(['n1', 'n2', 'n3', 'n4']);
});

it('아웃라인과 문서를 오간다', () => {
  const text = '## 가\n\n가의 글\n\n### 가1\n\n## 나\n';
  expect(markdownToNodes(text)).toEqual([{ text: '가', note: '가의 글', children: [{ text: '가1', note: '', children: [] }] }, { text: '나', note: '', children: [] }]);
  expect(nodesToMarkdown(markdownToNodes(text))).toBe(text);
  expect(nodesToMarkdown(markdownToNodes(text), { listFrom: 2 })).toBe('## 가\n\n가의 글\n\n- 가1\n\n## 나\n');
  expect(nodesToMarkdown([])).toBe('');
});

it('한 곳만 바뀌면 퍼뜨리고, 다르게 바뀌면 알린다', () => {
  const at = (...texts: string[]) => texts.map((text, index) => ({ id: String(index), text }));
  expect(spreadMirror('a', at('a', 'a'))).toEqual({ kind: 'same' });
  expect(spreadMirror('a', at('a', 'b', 'b'))).toEqual({ kind: 'spread', text: 'b', to: ['0'] });
  expect(spreadMirror('a', at('c', 'b', 'a'))).toMatchObject({ kind: 'conflict', texts: [{ text: 'c', ids: ['0'] }, { text: 'b', ids: ['1'] }] });
});
