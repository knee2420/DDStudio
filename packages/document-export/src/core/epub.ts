import { strToU8, zipSync, type Zippable } from 'fflate';
import type { ExportInput } from '../contract/types';
import { renderBody } from './html';
import { escapeHtml } from './marked';
import { prepare } from './prepare';
import { PROSE } from './prose';

const ENDINGS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp' };
const page = (language: string, title: string, body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeHtml(language)}"><head><title>${escapeHtml(title)}</title><link rel="stylesheet" type="text/css" href="prose.css"/></head><body>\n${body}</body></html>\n`;

/** 책 한 권. 같은 글이면 같은 번호를 받는다. idPrefix는 번호의 앞머리로, 앱의 이름을 준다 */
export async function toEpub(input: ExportInput, { idPrefix = 'book', id = `${idPrefix}-${hash(input.title + input.chapters.map(({ markdown }) => markdown).join('\0'))}`, modified = new Date() }: { idPrefix?: string; id?: string; modified?: Date } = {}): Promise<Uint8Array> {
  const files: Zippable = {};
  const items: string[] = [];
  const spine: string[] = [];
  const contents: string[] = [];
  for (const [chapter, { title, markdown }] of input.chapters.entries()) {
    const { markdown: text, pictures } = prepare(markdown);
    const sources = await Promise.all(
      pictures.map(async ({ target }, index) => {
        const asset = await input.readAsset(target, chapter);
        const ending = asset && ENDINGS[asset.type];
        if (!asset || !ending) return null;
        const name = `images/${chapter + 1}-${index + 1}.${ending}`;
        files[`OEBPS/${name}`] = [asset.bytes, { level: 0 }];
        items.push(`<item id="i${chapter + 1}-${index + 1}" href="${name}" media-type="${asset.type}"/>`);
        return name;
      }),
    );
    const { html, headings } = renderBody(text, '', (index) => (sources[index] ? { src: sources[index], width: pictures[index]!.width } : null), input.renderMath);
    const name = `chapter${chapter + 1}.xhtml`;
    files[`OEBPS/${name}`] = strToU8(page(input.language, title, html));
    items.push(`<item id="c${chapter + 1}" href="${name}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="c${chapter + 1}"/>`);
    const inner = headings.filter(({ level }) => level === 2).map((heading) => `<li><a href="${name}#${heading.id}">${heading.text}</a></li>`);
    contents.push(`<li><a href="${name}">${escapeHtml(title)}</a>${inner.length > 0 ? `<ol>${inner.join('')}</ol>` : ''}</li>`);
  }
  files['OEBPS/prose.css'] = strToU8(PROSE);
  files['OEBPS/nav.xhtml'] = strToU8(page(input.language, '차례', `<nav epub:type="toc"><h1>차례</h1><ol>${contents.join('')}</ol></nav>`));
  files['OEBPS/book.opf'] = strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${escapeHtml(id)}</dc:identifier><dc:title>${escapeHtml(input.title)}</dc:title><dc:language>${escapeHtml(input.language)}</dc:language>${input.author ? `<dc:creator>${escapeHtml(input.author)}</dc:creator>` : ''}<meta property="dcterms:modified">${modified.toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="prose.css" media-type="text/css"/>${items.join('')}</manifest><spine>${spine.join('')}</spine></package>`);
  files['META-INF/container.xml'] = strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  // mimetype은 맨 앞에, 줄이지 않고 담아야 읽는 프로그램이 알아본다
  return zipSync({ mimetype: [strToU8('application/epub+zip'), { level: 0 }], ...files }, { mtime: modified });
}

function hash(text: string): string {
  let value = 0xcbf29ce484222325n;
  for (const char of text) value = BigInt.asUintN(64, (value ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  return value.toString(16);
}
