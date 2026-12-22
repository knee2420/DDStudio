import { Extension } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';

/**
 * 붙여 넣기.
 * - 웹 페이지(HTML): 우리가 아는 서식만 남긴다. 저장하면 Markdown이 된다
 * - 글자만 있으면 Markdown으로 읽는다. Ctrl+Shift+V는 글자 그대로 넣는다
 */
export const HtmlPaste = Extension.create({
  name: 'htmlPaste',
  // 파일 붙여 넣기(FilePaste.ts)보다 먼저 본다
  priority: 110,
  addProseMirrorPlugins() {
    const { editor } = this;

    const readMarkdown = (text: string): Slice => {
      const doc = editor.schema.nodeFromJSON({ ...editor.markdown!.parse(text), attrs: undefined });
      // 처음과 끝이 문단이면 커서가 있는 줄에 이어 붙인다
      const open = (node: typeof doc.firstChild) => (node?.type.name === 'paragraph' ? 1 : 0);
      return new Slice(doc.content, open(doc.firstChild), open(doc.lastChild));
    };
    return [
      new Plugin({
        props: {
          transformPastedHTML: cleanHtml,
          clipboardTextParser: (text, _context, plain) => {
            // 비워 두면 ProseMirror가 글자 그대로 넣는다
            if (plain) return null as never;
            return readMarkdown(text);
          },
          handlePaste: (view, event, slice) => {
            const data = event.clipboardData;
            const insert = (content: Slice) => (view.dispatch(view.state.tr.replaceSelection(content).scrollIntoView()), true);
            // 코드 편집기의 HTML은 색뿐이라 글자를 쓴다
            const inCode = view.state.selection.$from.parent.type.spec.code;
            if (!inCode && data?.types.includes('vscode-editor-data')) return insert(readMarkdown(data.getData('text/plain')));
            // Word처럼 글과 그림 파일이 함께 오면 글을 쓴다
            return Boolean(data?.files.length && hasText(data.getData('text/html'))) && insert(slice);
          },
        },
      }),
    ];
  },
});

const hasText = (html: string) => Boolean(new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim());

/** 스키마에 맞지 않는 HTML을 고친다. 나머지 서식은 스키마가 거른다 */
export function cleanHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('script, style, noscript, template, button, svg').forEach((element) => element.remove());
  // 문서 안에 통째로 든 그림과 추적용 점은 버린다
  body.querySelectorAll('img').forEach((image) => {
    if (!/^(https?:|\/|\.|[\w-]+\/)/.test(image.getAttribute('src') ?? '') || image.width === 1) image.remove();
  });
  // Google Docs는 전체를 굵게(b)로 감싼다
  body.querySelectorAll('b[style*="font-weight:normal"], b[style*="font-weight: normal"]').forEach((element) => element.replaceWith(...element.childNodes));
  // GitHub 등의 할 일 목록
  body.querySelectorAll('li').forEach((item) => {
    const box = item.querySelector<HTMLInputElement>(':scope > input[type=checkbox], :scope > p > input[type=checkbox], :scope > label > input[type=checkbox]');
    if (!box || item.dataset.type === 'taskItem') return;
    item.dataset.type = 'taskItem';
    item.dataset.checked = String(box.hasAttribute('checked'));
    if (item.parentElement) item.parentElement.dataset.type = 'taskList';
    box.remove();
  });
  return body.innerHTML;
}
