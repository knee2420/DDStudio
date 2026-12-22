import { describe, expect, test } from 'vitest';
import { createEditor, serializeMarkdown } from '../../src/index';
import { TestHighlight } from './testHighlight';

describe('createEditor', () => {
  test('화면(DOM) 없이 Markdown을 열고, 명령으로 고치고, Markdown으로 쓴다', () => {
    expect('document' in globalThis).toBe(false);

    const editor = createEditor({ markdown: '제목\n' });
    editor.commands.setHeading({ level: 1 });
    editor.commands.insertContent({ type: 'text', text: '새 ' });

    expect(serializeMarkdown(editor.getJSON())).toBe('# 새 제목\n');
    editor.destroy();
  });

  test.each(['', '\n'])('보일 내용이 없는 파일도 빈 문서로 연다: %j', (markdown) => {
    const editor = createEditor({ markdown });
    expect(serializeMarkdown(editor.getJSON())).toBe('');
    editor.destroy();
  });

  test('extensions로 꽂은 확장이 켜진다', () => {
    const editor = createEditor({ markdown: '==강조==\n', extensions: [TestHighlight] });

    expect(editor.isActive('testHighlight')).toBe(true);
    expect(serializeMarkdown(editor.getJSON(), [TestHighlight])).toBe('==강조==\n');
    editor.destroy();
  });
});
