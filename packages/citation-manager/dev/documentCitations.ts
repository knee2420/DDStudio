// 앱이 Markdown 문서에 인용을 적는 본보기. 링크의 모양과 참고문헌 제목은 앱의 것이라 src에 두지 않는다.
import type { Citation } from 'contracts';
import { createCitations, formatInText, listReferences, type InTextOptions } from '../src/index';

export const { create } = createCitations<Citation>({ createId: () => crypto.randomUUID(), now: Date.now, extra: () => ({ sourceId: null, uri: null }) });

const LINK = /\[((?:\\.|[^\]\\])*)\]\(#cite-([^)]+)\)/g;
const HEADING = '## 참고문헌';

export const citationLink = (citation: Citation, styleId: string, options: InTextOptions = {}): string =>
  `[${formatInText(citation, styleId, options).replace(/([\\[\]*_`])/g, '\\$1')}](#cite-${citation.citationId})`;
export const readLabels = (markdown: string): string[] => [...markdown.matchAll(LINK)].map(([, label]) => label!.replace(/\\(.)/g, '$1'));

/** 본문의 인용을 이 양식으로 다시 적는다. 참고문헌이 있거나 부탁하면 함께 맞춘다 */
export function restyle(markdown: string, citations: ReadonlyMap<string, Citation>, styleId: string, withReferences = markdown.includes(HEADING)): string {
  const [body] = markdown.split(`\n\n${HEADING}`);
  const cited = [...new Set([...body!.matchAll(LINK)].map(([, , id]) => id!))].flatMap((id) => citations.get(id) ?? []);
  const text = body!.replace(LINK, (link, _label, id: string) => {
    const citation = citations.get(id);
    return citation ? citationLink(citation, styleId, { number: cited.indexOf(citation) + 1 }) : link;
  });
  return withReferences ? `${text.trimEnd()}\n\n${HEADING}\n\n${listReferences(cited, styleId).map((line) => `- ${line}`).join('\n')}\n` : text;
}
