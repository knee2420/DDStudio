let count = 0;

/** 도표를 SVG로 그린다. 문법이 틀리면 던진다. Mermaid는 용량이 커서 도표가 있는 문서를 열 때 불러온다 */
export async function drawDiagram(code: string, place: HTMLElement): Promise<string> {
  const { default: mermaid } = await import('mermaid');
  const { color, fontFamily } = getComputedStyle(place);
  mermaid.initialize({
    startOnLoad: false,
    // 문서에 든 HTML과 링크를 실행하지 않는다
    securityLevel: 'strict',
    // 틀렸을 때 페이지 끝에 오류 그림을 붙이지 않는다
    suppressErrorRendering: true,
    theme: isLight(color) ? 'dark' : 'neutral',
    fontFamily,
  });
  const { svg } = await mermaid.render(`dd-diagram-${(count += 1)}`, code);
  return svg;
}

/** 글자색이 밝으면 어두운 화면이다 */
function isLight(color: string): boolean {
  const context = new OffscreenCanvas(1, 1).getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return red * 0.299 + green * 0.587 + blue * 0.114 > 128;
}
