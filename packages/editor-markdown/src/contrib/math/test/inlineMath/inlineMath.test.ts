import { expect, onTestFinished, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { contribExtensions, createEditor, parseMarkdown, serializeMarkdown } from '../../../../index';

const extensions = contribExtensions();
const save = (...content: object[]) => serializeMarkdown({ type: 'doc', content: [{ type: 'paragraph', content }] }, extensions);
const text = (value: string) => ({ type: 'text', text: value });
const math = (latex: string) => ({ type: 'inlineMath', attrs: { latex } });
const inline = (markdown: string) => parseMarkdown(markdown, extensions).content![0].content!;

test('고른 글자를 수식으로 바꾼다', () => {
  expect(editMarkdown('넓이 r^2 이다\n', (editor) => editor.chain().setTextSelection({ from: 4, to: 7 }).setInlineMath().run())).toBe('넓이 $r^2$ 이다\n');
});

test('돈을 적은 글은 수식이 아니다', () => {
  for (const markdown of ['$5에서 $10까지\n', '$ x $ 이다\n', '$5-$10\n']) {
    expect(inline(markdown).map(({ type }) => type)).toEqual(['text']);
    expect(serializeMarkdown(parseMarkdown(markdown, extensions), extensions)).toBe(markdown);
  }
});

test.each([
  ['글자로 친 $', [text('값 $a$ 와 $b_1$')]],
  ['수식 바로 뒤의 숫자', [math('x'), text('2개')]],
  ['수식 앞의 $', [text('$'), math('x')]],
  ['붙어 있는 수식', [math('x'), math('y')]],
  ['굵은 수식', [{ ...math('a*b_c'), marks: [{ type: 'bold' }] }]],
])('저장하고 다시 열어도 같다: %s', (_name, content) => {
  const markdown = save(...content);
  const read = inline(markdown).flatMap(({ type, text, attrs }) => (type === 'text' ? [...text!] : [attrs!.latex]));
  const written = (content as { text?: string; attrs?: { latex: string } }[]).flatMap(({ text, attrs }) => (attrs ? [attrs.latex] : [...text!]));
  expect(read).toEqual(written);
  expect(serializeMarkdown(parseMarkdown(markdown, extensions), extensions)).toBe(markdown);
});

test('수식을 끝내는 글자가 들어와도 깨지지 않는다', () => {
  expect(save(math('a\n+ b'))).toBe('$a + b$\n');
  expect(save(math('\\text{$5}'))).toBe('$\\text{\\$5}$\n');
  expect(save(math('$x$'))).toBe('$x$\n');
  expect(save(math('x\\'))).toBe('$x$\n');
  expect(save(text('글'), math(' '))).toBe('글\n');
});

test('제목의 글자에 수식이 들어 있다', () => {
  const editor = createEditor({ markdown: '# 넓이 $r^2$\n', extensions });
  onTestFinished(() => editor.destroy());
  expect(editor.state.doc.firstChild!.textContent).toBe('넓이 $r^2$');
});

test.each([
  '**굵은 $x_1$**은 *기운 $y$ 글*\n',
  '**[@ id="hong" label="홍길동"]**에게\n',
  '값 {--$x$--}{++$x^2$++} 끝\n',
  '**글 {++$x$++} 글**\n',
  '[자료 $x$](https://example.com)\n',
])('서식 안에 든 수식과 멘션도 읽고 다시 쓰면 같다: %s', (markdown) => {
  expect(serializeMarkdown(parseMarkdown(markdown, extensions), extensions)).toBe(markdown);
});
