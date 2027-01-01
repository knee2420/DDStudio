import { Activity, type EditOperation, type Target } from 'contracts';
import { describe, expect, it } from 'vitest';
import { describeEditor, unknownNotations } from '../../src/editor/common/agent/documentGuide';
import { inspectDocumentBlocks, readBlocks, readDocumentText, splitMarkdown } from '../../src/editor/common/documentText';
import { requireNotExcluded, requireOnlyInside } from '../../src/editor/common/agent/editGuard';
import { applyOperations } from '../../src/editor/common/editOperations';
import { findInDocument } from '../../src/editor/common/findInDocument';
import { whatIsLeft } from '../../src/sessions/contrib/plan/common/whatIsLeft';

const uri = '문서.md';
const edit = (text: string, ...ops: EditOperation[]) => applyOperations(uri, text, ops);
const blockOf = (text: string, pred: (b: ReturnType<typeof readBlocks>[number]) => boolean) => readBlocks(uri, text).find(pred)!;

describe('editor-blocknote 단일 엔진 통합 — 계층 블록(parentId) 및 HTML 표/토글', () => {
  const htmlTable = [
    '<table>',
    '<tr>',
    '<th colspan="2" align="center" data-color="yellow">',
    '',
    '합친 제목',
    '',
    '</th>',
    '</tr>',
    '<tr>',
    '<td>',
    '',
    '셀1',
    '',
    '</td>',
    '<td>',
    '',
    '셀2',
    '',
    '</td>',
    '</tr>',
    '</table>',
  ].join('\n');

  it('HTML 병합 표를 쪼개지 않고 단일 table 블록으로 읽고 editTable로 고친다', () => {
    const doc = `# 보고서\n\n${htmlTable}\n\n끝 문단.\n`;
    const top = splitMarkdown(doc);
    expect(top.map((b) => b.type)).toEqual(['heading', 'table', 'paragraph']);

    const tableBlock = blockOf(doc, (b) => b.type === 'table');
    expect(tableBlock.options).toEqual({ format: 'html' });

    const next = edit(doc, {
      op: 'editTable',
      nodeId: tableBlock.nodeId,
      changes: [
        { action: 'setCell', row: 1, col: 0, content: '바뀐 셀1' },
        { action: 'addRow', cells: ['셀3', '셀4'] },
      ],
    });
    expect(next).toContain('바뀐 셀1');
    expect(next).toContain('셀3');
    expect(next.startsWith('# 보고서\n\n<table>')).toBe(true);
    expect(next.endsWith('\n\n끝 문단.\n')).toBe(true);
  });

  it('columns / tabs / callout / toggle 내부 자식 블록에 parentId를 부여하고 개별 수정한다', () => {
    const doc = [
      ':::callout {type="tip" title="요약"}',
      '',
      '콜아웃 첫 문단',
      '',
      ':::',
      '',
      ':::columns',
      '',
      ':::column {width="50"}',
      '',
      '왼쪽 글',
      '',
      ':::',
      '',
      ':::column {width="50"}',
      '',
      '| 키 | 값 |',
      '| --- | --- |',
      '| A | 1 |',
      '',
      ':::',
      '',
      ':::',
      '',
      '<details>',
      '<summary>세부 내용</summary>',
      '',
      '접힌 본문',
      '',
      '</details>',
      '',
    ].join('\n');

    const blocks = readBlocks(uri, doc);
    const callout = blocks.find((b) => b.type === 'callout')!;
    const calloutChild = blocks.find((b) => b.parentId === callout.nodeId)!;
    expect(calloutChild.text).toBe('콜아웃 첫 문단');

    const columns = blocks.find((b) => b.type === 'columns')!;
    const cols = blocks.filter((b) => b.parentId === columns.nodeId);
    expect(cols).toHaveLength(2);
    const leftChild = blocks.find((b) => b.parentId === cols[0]!.nodeId)!;
    const rightTable = blocks.find((b) => b.parentId === cols[1]!.nodeId)!;
    expect(leftChild.text).toBe('왼쪽 글');
    expect(rightTable.type).toBe('table');

    const toggle = blocks.find((b) => b.type === 'toggle')!;
    const toggleChild = blocks.find((b) => b.parentId === toggle.nodeId)!;
    expect(toggleChild.text).toBe('접힌 본문');

    // 한 배치에서 콜아웃 자식 replaceText + 왼쪽 열 insert + 오른쪽 열 표 editTable + 토글 자식 replace
    const next = edit(
      doc,
      { op: 'replaceText', nodeId: calloutChild.nodeId, find: '첫', replace: '수정된', nth: 1 },
      { op: 'insert', after: leftChild.nodeId, content: '왼쪽 추가 글' },
      { op: 'editTable', nodeId: rightTable.nodeId, changes: [{ action: 'setCell', row: 1, col: 1, content: '99' }] },
      { op: 'replace', from: toggleChild.nodeId, to: toggleChild.nodeId, content: '새 접힌 본문' },
    );

    expect(next).toContain(':::callout {type="tip" title="요약"}\n\n콜아웃 수정된 문단\n\n:::');
    expect(next).toContain(':::column {width="50"}\n\n왼쪽 글\n\n왼쪽 추가 글\n\n:::');
    expect(next).toContain('| A | 99 |');
    expect(next).toContain('<details>\n<summary>세부 내용</summary>\n\n새 접힌 본문\n\n</details>');
  });

  it('컨테이너 내부 찾기(findInDocument)가 부모와 자식에서 중복 매칭되지 않는다', () => {
    const doc = ':::callout {type="note"}\n\n고객은 왕이다.\n\n:::\n';
    const hits = findInDocument(uri, doc, { text: '고객', replacement: '사용자', matchCase: false, wholeWord: false, regex: false });
    expect(hits).toHaveLength(1);
    expect(hits[0]!.text).toBe('고객은');
  });

  it('컨테이너 자식만 고른 범위(requireOnlyInside) 안의 수정은 허용하고 밖은 막는다', () => {
    const doc = '바깥 글\n\n:::callout {type="note"}\n\n안쪽 글\n\n:::\n';
    const inner = blockOf(doc, (b) => b.text === '안쪽 글');
    const outer = blockOf(doc, (b) => b.text === '바깥 글');
    const innerTarget: Target = { uri, sourceId: null, snapshotId: null, anchor: { kind: 'node', nodeId: inner.nodeId, range: null }, label: '' };

    const editedInner = edit(doc, { op: 'replaceText', nodeId: inner.nodeId, find: '안쪽', replace: '내부', nth: 1 });
    expect(() => requireOnlyInside(uri, doc, doc, editedInner, [innerTarget])).not.toThrow();

    const editedOuter = edit(doc, { op: 'replaceText', nodeId: outer.nodeId, find: '바깥', replace: '외부', nth: 1 });
    expect(() => requireOnlyInside(uri, doc, doc, editedOuter, [innerTarget])).toThrow('고르지 않은');
  });
});

describe('각주 · 표 · 속성 단일 엔진 검증', () => {
  it('각주 달기는 코드 블록 안의 [^1]을 무시하고, 코드 블록 자체에 다는 것은 막는다', () => {
    const doc = '```md\n예시 [^1]\n```\n\n매출은 40억이다.\n';
    const code = blockOf(doc, (b) => b.type === 'code');
    const para = blockOf(doc, (b) => b.type === 'paragraph');

    expect(() =>
      edit(doc, { op: 'addFootnote', nodeId: code.nodeId, afterText: '예시', nth: 1, note: '금지', claimId: null, markIds: [] }),
    ).toThrow('코드 블록');

    const next = edit(
      doc,
      { op: 'addFootnote', nodeId: para.nodeId, afterText: '40억', nth: 1, note: '첫 줄\n\n둘째 줄', claimId: null, markIds: [] },
      { op: 'addFootnote', nodeId: para.nodeId, afterText: '매출', nth: 1, note: '두 번째 각주', claimId: null, markIds: [] },
    );
    expect(next).toBe('```md\n예시 [^1]\n```\n\n매출[^2]은 40억[^1]이다.\n\n[^1]: 첫 줄\n\n    둘째 줄\n\n[^2]: 두 번째 각주\n');
  });

  it('제외된 표 블록에 editTable을 시도하면 requireNotExcluded가 차단한다', () => {
    const doc = '| A | B |\n| --- | --- |\n| 1 | 2 |\n';
    const tbl = blockOf(doc, (b) => b.type === 'table');
    const excluded: Target = { uri, sourceId: null, snapshotId: null, anchor: { kind: 'node', nodeId: tbl.nodeId, range: null }, label: '' };
    expect(() =>
      requireNotExcluded(uri, doc, [{ op: 'editTable', nodeId: tbl.nodeId, changes: [{ action: 'setCell', row: 1, col: 0, content: '9' }] }], [excluded]),
    ).toThrow('뺀 자리');
  });

  it('setProperty가 editor-blocknote writeFrontmatter로 타입·삭제(null)를 처리한다', () => {
    const doc = '---\ntitle: 원본\ndone: false\n---\n\n본문\n';
    const updated = edit(doc, { op: 'setProperty', name: 'done', value: true }, { op: 'setProperty', name: 'tags', value: ['a', 'b'] });
    expect(updated).toContain('done: true');
    expect(updated).toContain('tags:');

    const removed = edit(doc, { op: 'setProperty', name: 'done', value: null });
    expect(removed).not.toContain('done:');
    expect(removed).toContain('title: 원본');
  });

  it('documentGuide와 unknownNotations가 editor-blocknote markdownSyntax와 자동 동기화된다', () => {
    const guide = describeEditor('md');
    const names = guide.map((item) => item.name);
    expect(names).toEqual(expect.arrayContaining(['paragraph', 'heading', 'table', 'callout', 'toggleListItem', 'mathBlock', 'pdf', 'footnote', 'properties']));

    const tableGuide = guide.find((item) => item.name === 'table')!;
    expect(tableGuide.options['data-color']).toEqual(expect.arrayContaining(['yellow', 'orange', 'purple', 'pink', 'brown']));

    // <details>와 <summary>는 토글 문법으로 등록되어 있으므로 오탐이 없어야 한다
    expect(unknownNotations('<details>\n<summary>제목</summary>\n\n내용\n\n</details>\n')).toEqual([]);
    expect(unknownNotations(':::unknownThing {a="1"} :::\n\n<script>x</script>')).toEqual([':::unknownThing', '<script>']);

    // toc, inlineMath 쓰임새가 빠지지 않고 properties는 중복되지 않으며 comment/insertion/deletion은 숨겨진다
    expect(names.filter((n) => n === 'properties')).toHaveLength(1);
    expect(guide.find((i) => i.name === 'toc')?.use).toContain('목차');
    expect(guide.find((i) => i.name === 'inlineMath')?.use).toContain('수식');
    expect(names).not.toContain('comment');
    expect(names).not.toContain('insertion');
    expect(names).not.toContain('deletion');
  });

  it('중첩 목록의 하위 항목만 개별 삭제·이동·수정하고, 콜아웃·토글 제목만 replaceText로 고친다', () => {
    const listDoc = '- 첫째\n  - 하위1\n  - 하위2\n- 둘째\n';
    const blocks = readBlocks(uri, listDoc);
    const parent = blocks.find((b) => b.text === '- 첫째')!;
    const sub1 = blocks.find((b) => b.text === '  - 하위1')!;
    const sub2 = blocks.find((b) => b.text === '  - 하위2')!;
    expect(sub1.parentId).toBe(parent.nodeId);
    expect(sub2.parentId).toBe(parent.nodeId);

    // 하위1만 삭제
    expect(edit(listDoc, { op: 'delete', from: sub1.nodeId, to: sub1.nodeId })).toBe('- 첫째\n  - 하위2\n- 둘째\n');
    // 상위 항목 제목만 replaceText
    expect(edit(listDoc, { op: 'replaceText', nodeId: parent.nodeId, find: '첫째', replace: '하나', nth: 1 })).toBe('- 하나\n  - 하위1\n  - 하위2\n- 둘째\n');

    // 콜아웃 제목과 토글 제목만 replaceText로 수정
    const containerDoc = ':::callout {type="tip" title="옛 제목"}\n\n안쪽 본문\n\n:::\n\n<details>\n<summary>옛 토글</summary>\n\n토글 본문\n\n</details>\n';
    const callout = blockOf(containerDoc, (b) => b.type === 'callout');
    const toggle = blockOf(containerDoc, (b) => b.type === 'toggle');
    const renamed = edit(
      containerDoc,
      { op: 'replaceText', nodeId: callout.nodeId, find: '옛 제목', replace: '새 제목', nth: 1 },
      { op: 'replaceText', nodeId: toggle.nodeId, find: '옛 토글', replace: '새 토글', nth: 1 },
    );
    expect(renamed).toBe(':::callout {type="tip" title="새 제목"}\n\n안쪽 본문\n\n:::\n\n<details>\n<summary>새 토글</summary>\n\n토글 본문\n\n</details>\n');
  });

  it('앞에 빈 줄이 있는 문서에도 속성을 여러 개 넣는다', () => {
    const set = (text: string, ...names: string[]) => edit(text, ...names.map((name): EditOperation => ({ op: 'setProperty', name, value: '값' })));
    for (const [text, rest] of [['', ''], ['\n', ''], ['\n\n본문\n', '본문\n'], ['본문\n', '본문\n']] as const) {
      const after = set(text, '가', '나', '다');
      expect(after.startsWith('---\n가: 값\n나: 값\n다: 값\n---\n'), JSON.stringify(text)).toBe(true);
      expect(after.trimEnd().endsWith(rest === '' ? '---' : '본문'), JSON.stringify(text)).toBe(true);
      expect(readBlocks(uri, after)[0]!.type).toBe('properties');
    }
    expect(set('\r\n\r\n본문\r\n', '가', '나')).toBe('---\r\n가: 값\r\n나: 값\r\n---\r\n본문\r\n');
  });

  it('번호 목록의 항목을 고치거나 지우면 그 항목만 바뀐다', () => {
    const doc = '앞\n\n1. 하나이다.\n2. 둘이다.\n3. 셋이다.\n\n뒤\n';
    const [, , second, third] = splitMarkdown(doc);
    expect(edit(doc, { op: 'replace', from: third!.nodeId, to: third!.nodeId, content: '3. 새 항목' })).toBe(doc.replace('3. 셋이다.', '3. 새 항목'));
    expect(edit(doc, { op: 'delete', from: second!.nodeId, to: second!.nodeId })).toBe(doc.replace('2. 둘이다.\n', ''));
    expect(edit(doc, { op: 'delete', from: third!.nodeId, to: third!.nodeId })).toBe(doc.replace('\n3. 셋이다.', ''));
  });

  it('정렬된 파이프 표에 addRow 해도 파이프 표로 유지되고, 긴 문서 재조회는 캐시로 1ms 미만이다', () => {
    const doc = '| 항목 | 값 |\n| :-- | --: |\n| A | 10 |\n';
    const tbl = blockOf(doc, (b) => b.type === 'table');
    const next = edit(doc, { op: 'editTable', nodeId: tbl.nodeId, changes: [{ action: 'addRow', cells: ['B', '20'] }] });
    expect(next).toBe('| 항목 | 값 |\n| :-- | --: |\n| A | 10 |\n| B | 20 |\n');

    const longDoc = Array.from({ length: 1000 }, (_, i) => `문단 ${i + 1}의 내용입니다.`).join('\n\n') + '\n';
    splitMarkdown(longDoc); // warm
    const started = performance.now();
    for (let i = 0; i < 20; i += 1) splitMarkdown(longDoc);
    expect(performance.now() - started).toBeLessThan(10);
  });

  it('document.read(원문 1.0배)와 document.inspectBlocks(필터·기본값 생략)가 역할별로 동작한다', () => {
    const doc = [
      '# 개요',
      '',
      '첫 문단입니다.',
      '',
      ':::callout {type="tip" title="핵심"}',
      '',
      '콜아웃 안쪽 설명',
      '',
      ':::',
      '',
      '| 키 | 값 |',
      '| --- | --- |',
      '| A | 10 |',
      '',
      '각주 문장[^1]',
      '',
      '[^1]: 출처',
      '',
    ].join('\n');

    // 1. 내용 읽기: 블록 JSON 사족 없이 원문 1.0배 반환
    const raw = readDocumentText(uri, doc);
    expect(raw.text).toBe(doc);
    expect(raw.next).toBeNull();

    // 2. 구조 정밀 조회: 표만 추출 + 기본값 필드(parentId=null, inView=true) 생략 확인
    const tablesOnly = inspectDocumentBlocks(uri, doc, { types: ['table'] });
    expect(tablesOnly.totalBlocks).toBe(7);
    expect(tablesOnly.blocks).toHaveLength(1);
    expect(tablesOnly.blocks[0]).toMatchObject({ type: 'table', options: { format: 'pipe' } });
    expect('parentId' in tablesOnly.blocks[0]!).toBe(false);
    expect('inView' in tablesOnly.blocks[0]!).toBe(false);

    // 3. parentId 필터: 콜아웃 직속 자식만 추출
    const callout = inspectDocumentBlocks(uri, doc, { types: ['callout'] }).blocks[0]!;
    const children = inspectDocumentBlocks(uri, doc, { parentId: callout.nodeId });
    expect(children.blocks.map((b) => [b.type, b.parentId, b.text])).toEqual([['paragraph', callout.nodeId, '콜아웃 안쪽 설명']]);

    // 4. query + includeText: false 뼈대 모드
    const queried = inspectDocumentBlocks(uri, doc, { query: '출처' });
    expect(queried.blocks).toHaveLength(1);
    expect(queried.blocks[0]!.type).toBe('footnote');

    const skeleton = inspectDocumentBlocks(uri, doc, { includeText: false });
    expect(skeleton.blocks.every((b) => (b.text?.length ?? 0) <= 40)).toBe(true);

    // 5. whatIsLeft가 document.inspectBlocks도 수정 후 재확인으로 인정한다
    const left = whatIsLeft({
      todos: [],
      agents: [],
      jobs: [],
      claims: [],
      evaluation: null,
      activities: [
        Activity.parse({ callId: 'c1', seq: 1, taskId: 't1', agentId: 'main', command: 'document.applyBlocks', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: '' }, status: 'done', text: '', items: [], at: 1 }),
        Activity.parse({ callId: 'c2', seq: 2, taskId: 't1', agentId: 'main', command: 'document.inspectBlocks', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: '' }, status: 'done', text: '', items: [], at: 2 }),
      ],
    });
    expect(left).toEqual([]);
  });
});
