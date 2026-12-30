import type { EditOperation } from 'contracts';
import { OUTLINE_FORMAT_VERSION, parseOutline, serializeOutline } from 'editor-outline';
import { describe, expect, it } from 'vitest';
import { findQuote, locate, nodeAt, quoteAt } from '../../src/editor/common/anchors';
import { headingBefore, readBlocks, splitMarkdown } from '../../src/editor/common/documentText';
import { applyOperations } from '../../src/editor/common/editOperations';
import { compareHunks, originOf, settleOrigins } from '../../src/workbench/contrib/review/common/hunks';

const doc = `---
제목: 보고서
---

# 매출

올해 매출은 40억이다.

- 첫째
- 둘째

| 해 | 값 |
| --- | --- |
| 2024 | 10 |

\`\`\`js
# 제목이 아님

a();
\`\`\`

끝 문단.
`;
const nodeOf = (text: string, wanted: string) => readBlocks('글.md', text).find((block) => block.text.includes(wanted))!.nodeId;
const edit = (text: string, ...operations: EditOperation[]) => applyOperations('글.md', text, operations);

describe('글을 덩이로', () => {
  it('나눈 자리를 이으면 원래 글이다', () => {
    const blocks = splitMarkdown(doc);
    expect(blocks.map((block) => block.type)).toEqual(['properties', 'heading', 'paragraph', 'listItem', 'listItem', 'table', 'code', 'paragraph']);
    for (const block of blocks) expect(doc.slice(block.start, block.end)).toBe(block.text);
  });
  it('같은 글이 여럿이면 번호로 가른다', () => {
    const blocks = splitMarkdown('같음\n\n같음\n');
    expect(blocks[1]!.nodeId).toBe(`${blocks[0]!.nodeId}-2`);
  });
  it('어느 제목 아래인지 안다', () => expect(headingBefore(readBlocks('글.md', doc), nodeOf(doc, '끝 문단'))).toBe('매출'));
  it('인용한 자리는 앞뒤 글까지 견주어 찾는다', () => {
    const text = '값은 10이다. 다른 값은 10이다.';
    const second = { start: text.lastIndexOf('10'), end: text.lastIndexOf('10') + 2 };
    expect(findQuote('글.md', text, quoteAt(text, second))).toEqual(second);
    expect(findQuote('글.md', '매출은 **40억**이다', { exact: '매출은 40억이다' })).toEqual({ start: 0, end: 13 });
  });
  it('고른 자리를 블록과 범위로 바꿨다가 되찾는다', () => {
    const start = doc.indexOf('40억');
    expect(locate('글.md', doc, nodeAt('글.md', doc, { start, end: start + 3 })!)).toEqual({ start, end: start + 3 });
  });
});

describe('할 일을 글에 적용', () => {
  it('바꾼 곳 말고는 한 글자도 달라지지 않는다', () => {
    expect(edit(doc, { op: 'replaceText', nodeId: nodeOf(doc, '40억'), find: '40억', replace: '50억', nth: 1 })).toBe(doc.replace('40억', '50억'));
  });
  it('한 블록에서 여러 번 바꿔도 몇 번째인지 밀리지 않는다', () => {
    const text = '가 가 가\n';
    const nodeId = nodeOf(text, '가');
    expect(edit(text, { op: 'replaceText', nodeId, find: '가', replace: '나나', nth: 1 }, { op: 'replaceText', nodeId, find: '가', replace: '다', nth: 3 })).toBe('나나 가 다\n');
  });
  it('넣고, 옮기고, 지운다', () => {
    expect(edit(doc, { op: 'insert', after: nodeOf(doc, '끝 문단'), content: '더한 문단.' })).toBe(`${doc.trimEnd()}\n\n더한 문단.\n`);
    expect(edit(doc, { op: 'insert', after: '', content: '맨 앞.' })).toBe(doc.replace('# 매출', '맨 앞.\n\n# 매출'));
    expect(edit('가\n\n나\n\n다\n', { op: 'move', from: nodeOf('가', '가'), to: nodeOf('가', '가'), after: nodeOf('다', '다') })).toBe('나\n\n다\n\n가\n');
    expect(edit('가\n\n나\n', { op: 'delete', from: nodeOf('나', '나'), to: nodeOf('나', '나') })).toBe('가\n');
  });
  it('각주는 본문을 두고 뒤에 단다', () => {
    expect(edit('값은 40억이다.\n', { op: 'addFootnote', nodeId: nodeOf('값은 40억이다.', '40억'), afterText: '40억', nth: 1, note: '보고서 3쪽', claimId: null, markIds: [] })).toBe('값은 40억[^1]이다.\n\n[^1]: 보고서 3쪽\n');
  });
  it('속성을 고치고, 없으면 만든다', () => {
    expect(edit(doc, { op: 'setProperty', name: '제목', value: '결산: 최종' })).toContain('제목: "결산: 최종"\n---');
    expect(edit('글\n', { op: 'setProperty', name: '상태', value: '끝' })).toBe('---\n상태: 끝\n---\n\n글\n');
  });
  it('읽은 뒤에 바뀌었으면 하나도 바꾸지 않는다', () => {
    expect(() => edit(doc, { op: 'replaceText', nodeId: '없음', find: 'a', replace: 'b', nth: 1 })).toThrow('바뀌어');
    expect(() => edit(doc, { op: 'replaceText', nodeId: nodeOf(doc, '40억'), find: '99억', replace: 'b', nth: 1 })).toThrow('없습니다');
  });
  it('줄바꿈이 CRLF인 파일은 CRLF로 남는다', () => {
    const text = '가\r\n\r\n나\r\n';
    expect(edit(text, { op: 'insert', after: nodeOf(text, '가'), content: '다\n라' })).toBe('가\r\n\r\n다\r\n라\r\n\r\n나\r\n');
  });
  it('아웃라인은 번호를 지키며 고친다', () => {
    const text = serializeOutline({ version: OUTLINE_FORMAT_VERSION, id: 'o', title: '', rootNodes: [{ id: 'a', text: '할 일', children: [{ id: 'b', text: '하나', children: [] }] }, { id: 'c', text: '둘', children: [] }] } as never);
    const next = applyOperations('일.outline', text, [{ op: 'replaceText', nodeId: 'a', find: '할 일', replace: '한 일', nth: 1 }, { op: 'setDone', nodeId: 'b', done: true }, { op: 'insert', after: 'c', content: '- 셋\n  - 넷' }]);
    const parsed = parseOutline(next);
    if (!parsed.success) throw new Error('읽지 못함');
    const { rootNodes } = parsed.document;
    expect(rootNodes.map((node) => [node.id === 'a', node.text])).toEqual([[true, '한 일'], [false, '둘'], [false, '셋']]);
    expect(rootNodes[0]!.children[0]).toMatchObject({ id: 'b', isCompleted: true });
    expect(rootNodes[2]!.children[0]!.text).toBe('넷');
  });
});

describe('고친 곳', () => {
  const by = (taskId: string) => ({ batchId: taskId, taskId, alsoBy: [], reason: taskId, refs: [] });
  const after = doc.replace('40억', '50억').replace('- 둘째\n', '').replace('끝 문단.', '끝 문단.\n\n더한 문단.');
  it('앞뒤 글과 자리, 묶음을 안다', () => {
    const { hunks } = compareHunks('글.md', doc, after);
    expect(hunks.map(({ hunk }) => [hunk.group, hunk.before, hunk.after])).toEqual([['본문', '올해 매출은 40억이다.', '올해 매출은 50억이다.'], ['목록', '- 둘째', ''], ['본문', '', '더한 문단.']]);
    const span = locate('글.md', after, hunks[0]!.hunk.target.anchor!)!;
    expect(after.slice(span.start, span.end)).toBe('올해 매출은 50억이다.');
  });
  it('같은 곳을 두 일이 고치면 둘 다 남고, 사람이 손봐도 임자는 그대로다', () => {
    const first = settleOrigins(compareHunks('글.md', doc, after).hunks, [], new Map(), by('가'), by('가'));
    const known = new Map(first.map(({ hunk }) => [hunk.hunkId, originOf(hunk)]));
    const owners = (hunks: typeof first) => hunks.map(({ hunk }) => [hunk.after, hunk.taskId, hunk.alsoBy]);
    const second = settleOrigins(compareHunks('글.md', doc, after.replace('50억', '60억').replace('더한 문단.', '더 고친 문단.')).hunks, first, known, by('나'), by('나'));
    expect(owners(second)).toEqual([['올해 매출은 60억이다.', '나', ['가']], ['', '가', []], ['더 고친 문단.', '나', ['가']]]);
    const byPerson = settleOrigins(compareHunks('글.md', doc, after.replace('50억', '55억')).hunks, first, known, null, by('나'));
    expect(owners(byPerson)[0]).toEqual(['올해 매출은 55억이다.', '가', []]);
  });
  it('빈 줄 차이는 다른 변경이 있으면 따로 묻지 않고, 그것뿐이면 무엇인지 말한다', () => {
    const written = compareHunks('글.md', '', '# 제목\n\n본문.\n\n');
    expect(written.hunks.map(({ hunk }) => hunk.after)).toEqual(['# 제목', '본문.']);
    expect(written.review!.compose(new Set([...written.hunks.map(({ changeId }) => changeId), written.blankChangeId!]))).toBe('');
    const [only, ...rest] = compareHunks('글.md', '본문.\n', '본문.\n\n').hunks;
    expect([rest.length, only!.hunk.group, only!.hunk.target.label]).toEqual([0, '빈 줄', '줄바꿈이나 빈 줄만 달라졌습니다']);
    expect(compareHunks('글.md', '가.\n', '나.\r\n').hunks.map(({ hunk }) => hunk.target.label)).toContain('줄바꿈이나 빈 줄만 달라졌습니다 (LF → CRLF)');
  });
  it('다른 곳을 정해도 남은 것의 번호는 그대로다', () => {
    const { review, hunks } = compareHunks('글.md', doc, after);
    const baseline = String(review!.compose(new Set(hunks.slice(1).map(({ changeId }) => changeId))));
    expect(baseline).toBe(doc.replace('40억', '50억'));
    expect(compareHunks('글.md', baseline, after).hunks.map(({ hunk }) => hunk.hunkId)).toEqual(hunks.slice(1).map(({ hunk }) => hunk.hunkId));
  });
});
