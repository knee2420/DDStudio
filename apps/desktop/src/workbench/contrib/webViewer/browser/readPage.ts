import type { WebviewTag } from 'electron';

/** 열린 페이지에서 받은 것. `text`는 화면에 보이는 글 전체이고, 칸에 친 값은 들어 있지 않다 */
export interface PageContent {
  html: string;
  text: string;
}

// 페이지 안에서 돈다. 같은 사이트의 끼워 넣은 칸까지 읽고, 읽지 못한 곳은 몇 개인지 적는다
const READ = `(() => {
  const texts = [];
  let closed = 0, drawn = 0;
  const visit = (root) => {
    texts.push(root.body ? root.body.innerText : [...root.children].map((each) => each.innerText || '').join('\\n'));
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) visit(node.shadowRoot);
      if (!node.checkVisibility()) continue;
      const { width, height } = node.getBoundingClientRect();
      if (width < 50 || height < 50) continue;
      if (node.localName === 'canvas') drawn += 1;
      if (node.localName === 'iframe') {
        const inner = node.contentDocument;
        if (inner && inner.body) visit(inner); else closed += 1;
      }
    }
  };
  visit(document);
  const missed = [closed && '다른 사이트를 끼워 넣은 칸 ' + closed + '개', drawn && '그림으로 그린 칸 ' + drawn + '개'].filter(Boolean);
  if (missed.length) texts.push('(글로 읽지 못한 곳: ' + missed.join(', ') + ')');
  return { html: document.documentElement.outerHTML, text: texts.join('\\n\\n').slice(0, 1000000) };
})()`;
export const readPage = (view: WebviewTag): Promise<PageContent> => view.executeJavaScript(READ) as Promise<PageContent>;
