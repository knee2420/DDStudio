import { describe, expect, onTestFinished, test } from 'vitest';
import { contribExtensions, createEditor, type DocumentEditor, readMarkdown } from '../../src/index';
import { before } from '../editMarkdown';

const open = (markdown: string): DocumentEditor => {
  const editor = createEditor({ markdown, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  return editor;
};

describe('replaceMarkdown', () => {
  test('인용문을 바꾼다. 서식도 쓸 수 있다', () => {
    const editor = open('하나 둘 셋\n');
    expect(editor.commands.replaceMarkdown({ at: { quote: '둘' }, markdown: '**2**' })).toBe(true);
    expect(readMarkdown(editor)).toBe('하나 **2** 셋\n');
    editor.commands.replaceMarkdown({ at: { quote: ' 셋' }, markdown: '' });
    expect(readMarkdown(editor)).toBe('하나 **2**\n');
  });

  test('제목 아래를 바꾼다. 다른 곳은 그대로다', () => {
    const editor = open('# 앞\n\n글\n\n# 가운데\n\n- 하나\n- 둘\n\n# 뒤\n\n끝\n');
    editor.commands.replaceMarkdown({ at: { heading: '가운데' }, markdown: '# 가운데\n\n- 하나\n- 셋\n- 넷\n\n더\n' });
    expect(readMarkdown(editor)).toBe('# 앞\n\n글\n\n# 가운데\n\n- 하나\n- 셋\n- 넷\n\n더\n\n# 뒤\n\n끝\n');
  });

  test('빈 자리에 블록을 넣는다. 글의 가운데면 글이 나뉜다', () => {
    const editor = open('앞뒤\n');
    const at = before(editor, '뒤');
    editor.commands.replaceMarkdown({ at: { from: at, to: at }, markdown: '- **굵게**\n- 둘\n' });
    expect(readMarkdown(editor)).toBe('앞\n\n- **굵게**\n- 둘\n\n뒤\n');
  });

  test('코드 안의 글자는 표기로 읽지 않는다', () => {
    const editor = open('```js\nconst a = 1;\n```\n');
    editor.commands.replaceMarkdown({ at: { quote: '1' }, markdown: '**2**' });
    expect(readMarkdown(editor)).toBe('```js\nconst a = **2**;\n```\n');
  });

  test('자리가 없거나 둘 이상이면 바꾸지 않는다', () => {
    const editor = open('같다 같다\n');
    expect(editor.commands.replaceMarkdown({ at: { quote: '같다' }, markdown: '다르다' })).toBe(false);
    expect(editor.commands.replaceMarkdown({ at: { quote: '없다' }, markdown: '있다' })).toBe(false);
    expect(readMarkdown(editor)).toBe('같다 같다\n');
  });

  test('제안 모드면 달라진 글자만 제안으로 남고, 거절하면 처음으로 돌아간다', () => {
    const markdown = '# 제목\n\n하나 둘 셋\n\n- 가\n- 나\n';
    const editor = open(markdown);
    editor.commands.setSuggesting(true);
    editor.commands.replaceMarkdown({ at: { heading: '제목' }, markdown: '# 제목\n\n하나 이 셋\n\n- 가\n- 다\n' });
    const suggested = readMarkdown(editor)!;
    expect(suggested).toMatch(/^# 제목\n\n하나 .*\{--둘--\}.* 셋\n\n- 가\n- /);
    expect(suggested).toContain('{++이++}');
    editor.commands.rejectAllSuggestions();
    expect(readMarkdown(editor)).toBe(markdown);
  });
});

describe('블록을 통째로 더하고 지우는 제안', () => {
  const before = '가\n\n나\n\n다\n';
  const after = '가\n\n## 새\n\n- 하나\n- 둘\n';

  test('파일에 제안으로 남는다', () => {
    const editor = open(before);
    editor.chain().setSuggesting(true).run();
    editor.commands.replaceMarkdown({ at: {}, markdown: after });
    expect(readMarkdown(editor)).toContain('{--나--}');
    expect(readMarkdown(editor)).toContain('{--다--}');
    expect(readMarkdown(editor)).toContain('## {++새++}');
    expect(readMarkdown(editor)).toContain('- {++하나++}\n- {++둘++}');
  });

  test.each([
    ['바로', '문단과 목록', before, after],
    ['파일에서 다시 열고', '문단과 목록', before, after],
    ['바로', '목록 지우기', '가\n\n- 하나\n- 둘\n\n나\n', '가\n\n나\n'],
    ['파일에서 다시 열고', '목록 지우기', '가\n\n- 하나\n- 둘\n\n나\n', '가\n\n나\n'],
    ['바로', '제목으로 바꾸기', '가\n\n나\n', '## 가\n\n나\n'],
    ['파일에서 다시 열고', '제목으로 바꾸기', '가\n\n나\n', '## 가\n\n나\n'],
  ])('%s 수락하거나 거절한다: %s', (when, _name, before, after) => {
    const suggest = () => {
      const editor = open(before);
      editor.commands.setSuggesting(true);
      editor.commands.replaceMarkdown({ at: {}, markdown: after });
      return when === '바로' ? editor : open(readMarkdown(editor)!);
    };
    const accepted = suggest();
    accepted.commands.acceptAllSuggestions();
    expect(readMarkdown(accepted)).toBe(after);
    const rejected = suggest();
    rejected.commands.rejectAllSuggestions();
    expect(readMarkdown(rejected)).toBe(before);
  });
});

describe('updateMarkdown', () => {
  test.each([
    ['글자', '하나\n\n둘\n', '하나\n\n둘둘\n'],
    ['블록 더하기와 빼기', '# 가\n\n나\n\n다\n', '나\n\n# 새\n\n다\n\n라\n'],
    ['속성', '---\na: 1\n---\n\n글\n', '---\na: 2\n---\n\n글\n'],
    ['속성 지우기', '---\na: 1\n---\n\n글\n', '글\n'],
    ['블록 종류', '글\n\n둘\n', '## 글\n\n> 둘\n'],
    ['목록', '- 가\n- 나\n  - 다\n', '- 가\n- 다\n  - 다\n  - 라\n- 마\n'],
    ['표', '| a | b |\n| --- | --- |\n| c | d |\n', '| a | b | e |\n| --- | --- | --- |\n| c | 디 | f |\n| g | h | i |\n'],
    ['열', ':::columns\n\n:::column\n\n가\n\n:::\n\n:::column\n\n나\n\n:::\n\n:::\n', ':::columns\n\n:::column\n\n나\n\n:::\n\n:::column\n\n다\n\n:::\n\n:::column\n\n라\n\n:::\n\n:::\n'],
    ['모두 지우기', '글\n\n둘\n', ''],
    ['빈 문서 채우기', '', '# 글\n\n둘\n'],
    ['비슷한 이모지', '가😀나\n', '가😁나\n'],
    ['되풀이되는 글자', '가가가\n', '가가\n'],
  ])('%s', (_name, before, after) => {
    const editor = open(before);
    editor.commands.updateMarkdown(after);
    expect(readMarkdown(editor)).toBe(after);
    editor.state.doc.check();
    editor.undo();
    expect(readMarkdown(editor)).toBe(before);
  });

  test('이모지를 반으로 자르지 않는다', () => {
    const editor = open('가😀나\n');
    const texts: string[] = [];
    editor._tiptapEditor.on('transaction', ({ transaction }) => {
      transaction.steps.forEach((step) => texts.push(JSON.stringify(step.toJSON())));
    });
    editor.commands.updateMarkdown('가😁나\n');
    expect(texts.join()).toContain('😁');
  });

  test('다른 곳을 고치면 커서가 그 글자에 남는다', () => {
    const editor = open('하나\n\n둘\n');
    editor.commands.setTextSelection(before(editor, '둘'));
    editor.commands.updateMarkdown('새 줄\n\n하나 고침\n\n둘\n');
    const { $from } = editor.state.selection;
    expect($from.parent.textContent).toBe('둘');
  });

  test('제안 모드여도 제안으로 남지 않는다', () => {
    const editor = open('하나\n');
    editor.commands.setSuggesting(true);
    editor.commands.updateMarkdown('둘\n');
    expect(readMarkdown(editor)).toBe('둘\n');
  });
});
