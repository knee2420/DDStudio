import { describe, expect, test } from 'vitest';
import {
  contribExtensions,
  createEditor,
  editTableInMarkdown,
  EditorError,
  extractKnownNotations,
  insertFootnoteInMarkdown,
  markdownSyntax,
  readDocumentBlocks,
} from '../src/index';

const extensions = contribExtensions();

describe('readDocumentBlocks (단일 엔진 블록 분할 + parentIndex 계층)', () => {
  test('HTML 병합·배경색 표와 <details> 토글을 쪼개지 않고 단일 블록 + 자식 계층으로 읽는다', () => {
    const md = [
      '---',
      'title: 테스트',
      '---',
      '',
      '<table>',
      '<tr>',
      '<th colspan="2" align="center" data-color="yellow">',
      '',
      '합친 칸',
      '',
      '</th>',
      '</tr>',
      '<tr>',
      '<td>',
      '',
      '하나',
      '',
      '</td>',
      '<td>',
      '',
      '둘',
      '',
      '</td>',
      '</tr>',
      '</table>',
      '',
      '<details>',
      '<summary>접힌 제목</summary>',
      '',
      '안쪽 첫 문단',
      '',
      '안쪽 둘째 문단',
      '',
      '</details>',
      '',
    ].join('\n');

    const blocks = readDocumentBlocks(md, extensions);
    const top = blocks.filter((b) => b.parentIndex === null);
    expect(top.map((b) => b.type)).toEqual(['properties', 'table', 'toggle']);
    expect(top[1]!.options).toEqual({ format: 'html' });
    expect(top[2]!.options).toEqual({ title: '접힌 제목' });

    const toggleIndex = blocks.findIndex((b) => b.type === 'toggle');
    const children = blocks.filter((b) => b.parentIndex === toggleIndex);
    expect(children.map((b) => [b.type, b.text])).toEqual([
      ['paragraph', '안쪽 첫 문단'],
      ['paragraph', '안쪽 둘째 문단'],
    ]);

    for (const block of blocks) expect(md.slice(block.start, block.end)).toBe(block.text);
  });

  test('columns / tabs / callout 중첩 컨테이너에 parentIndex 계층을 정확히 부여한다', () => {
    const md = [
      ':::callout {type="warning" title="주의"}',
      '',
      '콜아웃 본문',
      '',
      ':::',
      '',
      ':::columns',
      '',
      ':::column {width="40"}',
      '',
      '왼쪽 문단',
      '',
      ':::',
      '',
      ':::column {width="60"}',
      '',
      '오른쪽 문단',
      '',
      ':::',
      '',
      ':::',
      '',
      ':::tabs',
      '',
      ':::tab {title="첫째"}',
      '',
      '첫 탭 글',
      '',
      ':::',
      '',
      ':::tab {title="둘째"}',
      '',
      '둘째 탭 글',
      '',
      ':::',
      '',
      ':::',
      '',
    ].join('\n');

    const blocks = readDocumentBlocks(md, extensions);
    for (const block of blocks) expect(md.slice(block.start, block.end)).toBe(block.text);

    const calloutIdx = blocks.findIndex((b) => b.type === 'callout');
    expect(blocks[calloutIdx]!.options).toEqual({ type: 'warning', title: '주의' });
    expect(blocks.filter((b) => b.parentIndex === calloutIdx).map((b) => b.text)).toEqual(['콜아웃 본문']);

    const columnsIdx = blocks.findIndex((b) => b.type === 'columns');
    const cols = blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.parentIndex === columnsIdx);
    expect(cols.map(({ b }) => [b.type, b.options])).toEqual([
      ['column', { width: '40' }],
      ['column', { width: '60' }],
    ]);
    expect(blocks.filter((b) => b.parentIndex === cols[0]!.i).map((b) => b.text)).toEqual(['왼쪽 문단']);
    expect(blocks.filter((b) => b.parentIndex === cols[1]!.i).map((b) => b.text)).toEqual(['오른쪽 문단']);

    const tabsIdx = blocks.findIndex((b) => b.type === 'tabs');
    const tabs = blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.parentIndex === tabsIdx);
    expect(tabs.map(({ b }) => [b.type, b.options])).toEqual([
      ['tab', { title: '첫째' }],
      ['tab', { title: '둘째' }],
    ]);
    expect(blocks.filter((b) => b.parentIndex === tabs[1]!.i).map((b) => b.text)).toEqual(['둘째 탭 글']);
  });

  test('CRLF 파일에서도 모든 블록의 start/end 오프셋이 원문과 정확히 일치한다', () => {
    const md = '---\r\ntitle: A\r\n---\r\n\r\n# 제목\r\n\r\n본문 글\r\n';
    const blocks = readDocumentBlocks(md, extensions);
    expect(blocks.map((b) => b.type)).toEqual(['properties', 'heading', 'paragraph']);
    for (const block of blocks) expect(md.slice(block.start, block.end)).toBe(block.text);
  });

  test('extractKnownNotations가 markdownSyntax에서 컨테이너와 HTML 태그를 추출한다', () => {
    const { containers, tags } = extractKnownNotations(markdownSyntax);
    expect(containers).toEqual(expect.arrayContaining(['callout', 'columns', 'column', 'tabs', 'tab', 'pdf', 'video', 'audio', 'youtube', 'toc', 'bookmark', 'embed', 'documentEmbed', 'syncedSource', 'syncedBlock']));
    expect(tags).toEqual(expect.arrayContaining(['table', 'details', 'summary', 'u']));
  });
});

describe('Footnote 통합 명령 (UI + 헤드리스 단일 경로)', () => {
  test('코드 블록 안의 [^1]을 무시하고 AST 기준으로 [^1]부터 발번한다', () => {
    const md = '```md\n예시 [^1]\n```\n\n매출은 40억이다.\n';
    const blocks = readDocumentBlocks(md, extensions);
    const para = blocks.find((b) => b.type === 'paragraph')!;
    const next = insertFootnoteInMarkdown(md, {
      blockRange: { start: para.start, end: para.end },
      afterText: '40억',
      note: '보고서 3쪽',
      extensions,
    });
    expect(next).toBe('```md\n예시 [^1]\n```\n\n매출은 40억[^1]이다.\n\n[^1]: 보고서 3쪽\n');
  });

  test('코드 블록에 각주를 달려고 하면 footnoteInCodeBlock 오류를 낸다', () => {
    const md = '```js\nconst a = 1;\n```\n';
    const code = readDocumentBlocks(md, extensions)[0]!;
    expect(() =>
      insertFootnoteInMarkdown(md, {
        blockRange: { start: code.start, end: code.end },
        afterText: 'const a',
        note: '금지',
        extensions,
      }),
    ).toThrow(EditorError);
  });

  test('createEditor에서 직접 addFootnote({ at, note })를 호출해도 동일하게 동작한다', () => {
    const editor = createEditor({ markdown: '매출은 40억이다.\n', extensions });
    try {
      expect(editor.commands.addFootnote({ at: { quote: '40억' }, note: '첫 줄\n\n둘째 줄' })).toBe(true);
      expect(editor.getMarkdown()).toBe('매출은 40억[^1]이다.\n\n[^1]: 첫 줄\n\n    둘째 줄\n');
    } finally {
      editor.destroy();
    }
  });
});

describe('TableCommands (editTable 단일 엔진 명령)', () => {
  const pipe = '| 항목 | 값 |\n| --- | --- |\n| A | 10 |\n';

  test('파이프 표에 행·열 추가와 셀 수정을 하면 깔끔한 파이프 표로 유지된다', () => {
    const next = editTableInMarkdown(
      pipe,
      [
        { action: 'setCell', row: 1, col: 1, content: '**20**' },
        { action: 'addRow', cells: ['B', '30'] },
        { action: 'addColumn', header: '비고', cells: ['수정됨', '신규'] },
      ],
      extensions,
    );
    expect(next).toBe('| 항목 | 값 | 비고 |\n| --- | --- | --- |\n| A | **20** | 수정됨 |\n| B | 30 | 신규 |');
  });

  test('셀 배경색·병합을 적용하면 자동으로 HTML <table>로 전환되고, 풀면 다시 파이프 표로 돌아온다', () => {
    const styled = editTableInMarkdown(
      pipe,
      [
        { action: 'setCellStyle', row: 1, col: 0, backgroundColor: 'yellow', align: 'center' },
        { action: 'mergeCells', fromRow: 0, fromCol: 0, toRow: 0, toCol: 1 },
      ],
      extensions,
    );
    expect(styled).toContain('<table>');
    expect(styled).toContain('colspan="2"');
    expect(styled).toContain('data-color="yellow"');
    expect(styled).toContain('align="center"');

    const back = editTableInMarkdown(
      styled,
      [
        { action: 'splitCell', row: 0, col: 0 },
        { action: 'setCell', row: 0, col: 0, content: '항목' },
        { action: 'setCell', row: 0, col: 1, content: '값' },
        { action: 'setCellStyle', row: 1, col: 0, backgroundColor: null, align: null },
      ],
      extensions,
    );
    expect(back).not.toContain('<table>');
    expect(back).toContain('| 항목 | 값 |');
  });

  test('헤더 열(headerCols)과 행·열 삭제를 지원한다', () => {
    const next = editTableInMarkdown(
      '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n',
      [
        { action: 'deleteColumn', col: 2 },
        { action: 'deleteRow', row: 2 },
        { action: 'setHeader', headerRows: 1, headerCols: 1 },
      ],
      extensions,
    );
    expect(next).toContain('scope="row"');
    expect(next).not.toContain('C');
    expect(next).not.toContain('4');
  });

  test('정렬(:--, :-:, --:)이 있는 파이프 표에 addRow 해도 HTML 표로 바뀌지 않고 파이프 표로 유지된다', () => {
    const aligned = '| 왼쪽 | 가운데 | 오른쪽 |\n| :-- | :-: | --: |\n| A | B | 1 |\n';
    const next = editTableInMarkdown(aligned, [{ action: 'addRow', cells: ['C', 'D', '2'] }], extensions);
    expect(next).not.toContain('<table>');
    expect(next).toBe('| 왼쪽 | 가운데 | 오른쪽 |\n| :-- | :-: | --: |\n| A | B | 1 |\n| C | D | 2 |');
  });
});

describe('중첩 목록(parentIndex)과 긴 문서 성능', () => {
  test('중첩 목록의 하위 항목을 개별 블록(parentIndex)으로 읽는다', () => {
    const md = '- 첫째\n  - 하위1\n    - 손자1\n  - 하위2\n- 둘째\n';
    const blocks = readDocumentBlocks(md, extensions);
    for (const block of blocks) expect(md.slice(block.start, block.end)).toBe(block.text);
    expect(blocks.map((b) => [b.type, b.parentIndex, b.text.split('\n')[0]])).toEqual([
      ['listItem', null, '- 첫째'],
      ['listItem', 0, '  - 하위1'],
      ['listItem', 1, '    - 손자1'],
      ['listItem', 0, '  - 하위2'],
      ['listItem', null, '- 둘째'],
    ]);
  });

  test('1,000블록 긴 문서도 청크 분할로 빠르게 읽는다', () => {
    const longDoc = Array.from({ length: 1000 }, (_, i) => `문단 번호 ${i + 1}의 본문입니다.`).join('\n\n') + '\n';
    const started = performance.now();
    const blocks = readDocumentBlocks(longDoc, extensions);
    const elapsed = performance.now() - started;
    expect(blocks).toHaveLength(1000);
    expect(elapsed).toBeLessThan(120);
  });
});

describe('어떤 글도 블록에서 빠지지 않는다', () => {
  /** 최상위 블록 밖에 남은 글. 있으면 에이전트가 읽지 못하고, 고칠 때 찌꺼기로 남는다 */
  const lostIn = (md: string): string => {
    let pos = 0;
    let lost = '';
    for (const block of readDocumentBlocks(md, extensions)) {
      if (block.parentIndex !== null) continue;
      expect(block.start).toBeGreaterThanOrEqual(pos);
      lost += md.slice(pos, block.start).trim();
      pos = block.end;
    }
    return lost + md.slice(pos).trim();
  };

  test.each([
    ['이어진 항목', '1. 하나\n2. 둘\n3. 셋\n\n끝\n', [[null, '1. 하나'], [null, '2. 둘'], [null, '3. 셋'], [null, '끝']]],
    ['안쪽 번호', '1. 같음\n   1. 같음\n   2. 안둘\n1. 같음\n', [[null, '1. 같음\n   1. 같음\n   2. 안둘'], [0, '   1. 같음'], [0, '   2. 안둘'], [null, '1. 같음']]],
    ['여러 줄과 빈 줄', '3. 셋\n   이어짐\n\n   문단\n\n4. 넷\n', [[null, '3. 셋\n   이어짐\n\n   문단'], [null, '4. 넷']]],
    ['안쪽 불릿', '1. 가\n   - 나\n2. 다\n', [[null, '1. 가\n   - 나'], [0, '   - 나'], [null, '2. 다']]],
  ])('번호 목록 · %s', (_, md, expected) => {
    expect(readDocumentBlocks(md, extensions).map((block) => [block.parentIndex, block.text])).toEqual(expected);
    const crlf = md.replaceAll('\n', '\r\n');
    expect(readDocumentBlocks(crlf, extensions).map((block) => [block.parentIndex, block.text.replaceAll('\r\n', '\n')])).toEqual(expected);
  });

  test('여러 문법을 둘씩 이어도 그렇다', () => {
    const pieces = [
      '문단', '# 제목', '제목\n===', '> 인용\n> 둘', '> [!note] 말\n> 안', '```ts\na\n\nb\n```', '~~~\n1. x\n~~~', '---', '| a | b |\n| :-- | --- |\n| 1 | 2 |',
      '<table>\n<tr>\n<td>\n\n가\n\n</td>\n</tr>\n</table>', '<details>\n<summary>접기</summary>\n\n1. 안\n2. 둘\n\n</details>', ':::callout {type="tip"}\n\n1. 가\n2. 나\n\n:::',
      ':::columns\n\n:::column {width="50"}\n\n왼\n\n:::\n\n:::', '::::columns\n:::column\n왼\n:::\n::::', '- 가\n- 나\n  - 다', '* 가\n\n* 나', '1. 하나\n2. 둘\n3. 셋', '1) 가\n2) 나',
      '1. 하나\n   1. 안\n   2. 안둘\n2. 둘', '1. 가\n   ```\n   2. x\n   ```\n2. 나', 'a. 가\nb. 나', ' 1. 들임\n2. 덜', '- [ ] 할\n  - [x] 안\n- [ ] 둘', '- 가\n  1. 나\n  2. 다', '\t탭 코드', '$$\nx^2\n$$',
      '[^1]: 각주\n    이음', '[a]: https://x.y', '<div>\n글\n</div>', '<!-- 주석 -->', '1.', ':::', '```\n닫지 않음',
    ];
    const bad = pieces.flatMap((first) => pieces.flatMap((second) => ['\n', '\n\n'].map((gap) => `${first}${gap}${second}\n\n끝\n`))).filter((md) => lostIn(md) !== '');
    expect(bad).toEqual([]);
  });
});
