import type { ExportAsset, ExportInput, Paper } from '../contract/types';
import type { Tokens } from 'marked';
import { cleanHtml, createMarked, escapeHtml, isSafeLink, type MathToken } from './marked';
import { prepare } from './prepare';
import { PROSE } from './prose';

export interface HtmlBody {
  html: string;
  headings: { id: string; level: number; text: string }[];
}

/** 한 장의 본문. 그림 주소는 부르는 쪽이 정한다 */
export function renderBody(markdown: string, prefix: string, pictureOf: (index: number) => { src: string; width: number | null } | null, renderMath?: ExportInput['renderMath']): HtmlBody {
  const headings: HtmlBody['headings'] = [];
  const marked = createMarked();
  if (renderMath) {
    const renderer = (token: Tokens.Generic) => ((token as MathToken).isBlock ? `<p class="math">${renderMath((token as MathToken).text, true)}</p>\n` : renderMath((token as MathToken).text, false));
    marked.use({ extensions: [{ name: 'math', renderer }] });
  }
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const id = `${prefix}h${headings.length + 1}`;
        headings.push({ id, level: depth, text: html.replace(/<[^>]+>/g, '') });
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      html: ({ text }) => cleanHtml(text),
      link({ href, tokens }) {
        const text = this.parser.parseInline(tokens);
        return isSafeLink(href) ? `<a href="${escapeHtml(href)}">${text}</a>` : text;
      },
      image({ href, text }) {
        const picture = href.startsWith('asset:') ? pictureOf(Number(href.slice(6))) : null;
        return picture ? `<img src="${escapeHtml(picture.src)}" alt="${escapeHtml(text)}"${picture.width ? ` width="${picture.width}"` : ''} />` : `<span class="missing">${escapeHtml(text)}</span>`;
      },
      checkbox: ({ checked }) => (checked ? '☑ ' : '☐ '),
      br: () => '<br />',
      hr: () => '<hr />\n',
    },
  });
  return { html: marked.parse(markdown, { async: false }), headings };
}

export interface HtmlOptions {
  paper?: Paper;
  /** 맨 앞에 차례를 넣는다 */
  contents?: boolean;
}

/** 그림까지 담은 한 파일. 인쇄하면 그대로 PDF가 된다 */
export async function toHtml(input: ExportInput, { paper = 'A4', contents = false }: HtmlOptions = {}): Promise<string> {
  const bodies = await Promise.all(
    input.chapters.map(async ({ markdown }, chapter) => {
      const { markdown: text, pictures } = prepare(markdown);
      const assets = await Promise.all(pictures.map(({ target }) => input.readAsset(target, chapter)));
      return renderBody(text, `c${chapter + 1}-`, (index) => (assets[index] ? { src: dataUrl(assets[index]), width: pictures[index]!.width } : null), input.renderMath);
    }),
  );
  const list = bodies.flatMap(({ headings }) => headings.filter(({ level }) => level <= 3)).map(({ id, level, text }) => `<li class="l${level}"><a href="#${id}">${text}</a></li>`);
  return `<!doctype html>
<html lang="${escapeHtml(input.language)}">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'" />
<title>${escapeHtml(input.title)}</title>
${input.author ? `<meta name="author" content="${escapeHtml(input.author)}" />\n` : ''}<style>${PROSE}\n@page { size: ${paper}; margin: 20mm 18mm; }</style>
</head>
<body>
${contents && list.length > 0 ? `<nav><h2>차례</h2><ul>${list.join('')}</ul></nav>\n` : ''}${bodies.map(({ html }) => `<article>\n${html}</article>`).join('\n')}
</body>
</html>
`;
}

function dataUrl({ bytes, type }: ExportAsset): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}
