/** 수식과 다이어그램을 그린다. 쓰는 문서를 열 때 불러온다 */
export async function renderMath(source: string, element: HTMLElement, isBlock: boolean): Promise<void> {
  const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  katex.render(source, element, { displayMode: isBlock, strict: 'ignore', maxSize: 20 });
}

let count = 0;
export async function renderDiagram(source: string, element: HTMLElement): Promise<void> {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    // 문서에 든 HTML과 링크를 실행하지 않는다
    securityLevel: 'strict',
    // 틀렸을 때 화면 끝에 오류 그림을 붙이지 않는다
    suppressErrorRendering: true,
    theme: document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'neutral',
    fontFamily: getComputedStyle(document.body).fontFamily,
  });
  const { svg } = await mermaid.render(`app-diagram-${(count += 1)}`, source);
  element.innerHTML = svg;
}
