import { expect, test } from 'vitest';
import { linkDocuments, participant } from '../../../dev/linkDocuments';
import { sampleServices } from '../../../dev/sampleServices';
import { contribExtensions, createEditor } from '../../../src/index';
import { openEditor } from '../../openEditor';

const html = async (source: string) => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  opened.paste({ 'text/html': source, 'text/plain': '글자만' });
  return opened.markdown();
};

test('HTML: 아는 서식만 남긴다', async () => {
  expect(await html('<h2 style="color:red">제목</h2><p>글 <b>굵게</b> <a href="https://a.com">링크</a><script>1</script></p><ul><li>하나</li></ul>')).toBe(
    '## 제목\n\n글 **굵게** [링크](https://a.com)\n\n- 하나\n',
  );
});

test('HTML: 표와 할 일', async () => {
  expect(await html('<table><tr><th>a</th></tr><tr><td>b</td></tr></table>')).toBe('| a |\n| --- |\n| b |\n');
  expect(await html('<ul><li><input type="checkbox" checked> 끝난 일</li></ul>')).toBe('- [x] 끝난 일\n');
});

test('글자: Markdown으로 읽는다', async () => {
  const opened = await openEditor('앞\n');
  opened.cursorAfter('앞');
  opened.paste({ 'text/plain': '**굵게** [tag name="여행"]\n\n- 하나\n- 둘' });
  expect(opened.markdown()).toBe('앞**굵게** [tag name="여행"]\n\n- 하나\n- 둘\n');
});

test('코드 편집기에서 복사한 것은 색을 버리고 글자를 읽는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  opened.paste({ 'text/html': '<div><span># 제목</span></div>', 'text/plain': '# 제목', 'vscode-editor-data': '{}' });
  expect(opened.markdown()).toBe('# 제목\n');
});

test.each([false, true])('파일 여럿: 저장을 기다리는 동안 앞의 글이 바뀌어도 붙여 넣은 자리에 순서대로 들어간다 (함께 고치기: %s)', async (shared) => {
  const [me, other] = [participant('나', '#1a7f3c'), participant('에이전트', '#6a00f5')];
  const saves: (() => void)[] = [];
  const services = sampleServices({ saveFile: (file) => new Promise((resolve) => saves.push(() => resolve(`files/${file.name}`))) });
  const opened = await openEditor('앞\n\n여기 뒤에 파일\n', { services, ...(shared && { collaboration: me }) });
  linkDocuments(me, other);
  const author = shared ? createEditor({ markdown: '', extensions: contribExtensions(), collaboration: other }) : opened.editor;
  const write = (text: string) => author.commands.insertContentAt(3, { type: 'text', text });

  opened.cursorAfter('파일');
  opened.paste({}, ['하나.zip', '둘.zip', '셋.zip'].map((name) => new File(['x'], name)));
  for (const [index, text] of ['맨 ', '더 ', '또 '].entries()) {
    await expect.poll(() => saves.length).toBe(index + 1);
    write(text);
    saves[index]();
  }
  await expect.poll(opened.markdown).toBe('또 더 맨 앞\n\n여기 뒤에 파일\n\n[하나.zip](files/하나.zip)\n\n[둘.zip](files/둘.zip)\n\n[셋.zip](files/셋.zip)\n');
});

test('끌어 놓은 파일: 맞는 블록이 되고, 없으면 파일 블록이 된다. 파일 블록은 링크로 저장한다', async () => {
  const opened = await openEditor('글\n');
  const { x, y } = opened.container.querySelector('[data-content-type=paragraph]')!.getBoundingClientRect();
  const dataTransfer = new DataTransfer();
  for (const [name, type] of [['자료.zip', 'application/zip'], ['a.pdf', 'application/pdf'], ['a.png', 'image/png']]) dataTransfer.items.add(new File(['x'], name, { type }));
  opened.editor.view.dom.dispatchEvent(new DragEvent('drop', { dataTransfer, clientX: x + 5, clientY: y + 5, bubbles: true, cancelable: true }));
  await expect.poll(opened.markdown).toContain('files/a.png');
  expect(opened.editor.document.map(({ type }) => type)).toEqual(expect.arrayContaining(['file', 'pdf', 'image']));
  expect(opened.markdown()).toContain('[자료.zip](files/자료.zip)');
});

// 화면 모양을 그대로 내보내면 버튼과 고르는 칸의 글자까지 붙는다
test.each([
  [':::callout {type="tip" title="제목"}\n\n글\n\n:::', '도움말: 제목글'],
  [':::tabs\n\n:::tab {title="하나"}\n\n첫째\n\n:::\n\n:::', '하나첫째'],
  [':::bookmark {url="https://a.com" title="이름" description="설명"} :::', '이름'],
  [':::embed {url="https://a.com"} :::', 'https://a.com'],
  [':::pdf {src="a.pdf"} :::', 'a.pdf'],
  [':::documentEmbed {target="회의록"} :::', '회의록'],
])('다른 프로그램에 붙일 때는 내용만 나간다: %s', async (markdown, text) => {
  const { editor } = await openEditor(`${markdown}\n`);
  const copied = new DOMParser().parseFromString(editor.blocksToHTMLLossy(editor.document), 'text/html').body;
  expect(copied.textContent).toBe(text);
  expect(copied.querySelector('button, input, select, iframe')).toBeNull();
});
