import { hostOf } from '../../webViewer/common/webViewer';
import type { ISourceHostService, SourceRecord } from './sourceHost';
import type { WebRegion } from './sources';

/** 글 안에 있는 것보다 긴 울타리로 감싼다. 페이지의 글이 울타리 밖으로 나오지 않는다 */
function fence(text: string, language: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const wall = '`'.repeat(longest + 1);
  return `${wall}${language}\n${text}\n${wall}`;
}
const inline = (text: string) => text.replace(/[`\r\n]+/g, ' ');

/** 웹 탭에서 사람이 짚은 자리를 글과 그림으로 고정한다. 페이지가 바뀌어도 그때 본 것이 남는다 */
export async function keepWebRegion(sources: ISourceHostService, { url, title, selector, text, html, styles, width, image }: WebRegion, signal: AbortSignal): Promise<SourceRecord[]> {
  const name = `${(title || hostOf(url)).slice(0, 70)} · 짚은 자리`;
  const about = { title: name, url };
  const body = [
    `# ${inline(name)}`,
    `- 주소: ${inline(url)}\n- 자리(selector): \`${inline(selector)}\`\n- 보던 폭: ${width}px`,
    '## 보이는 글', fence(text || '(글 없음)', 'text'),
    '## 스타일', fence(Object.entries(styles).map(([key, value]) => `${key}: ${value};`).join('\n'), 'css'),
    '## HTML', fence(html, 'html'),
  ].join('\n\n');
  const added = [await sources.add({ ...about, name: `${name}.md`, bytes: new TextEncoder().encode(body) })];
  if (image) added.push(await sources.add({ url, title: `${name} 그림`, name: `${name} 그림.png`, bytes: image }));
  return Promise.all(added.map((record) => sources.describe(record, signal)));
}
