import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type IParagraphOptions, type IRunOptions, type ParagraphChild } from 'docx';
import type { Token, Tokens } from 'marked';
import type { ExportAsset, ExportInput } from '../contract/types';
import { createMarked, isSafeLink } from './marked';
import { prepare, type Picture } from './prepare';

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const FONT = '맑은 고딕';
/** 쪽의 글 너비(픽셀). 더 넓은 그림은 줄인다 */
const WIDEST = 600;
const DEPTHS = [0, 1, 2, 3, 4, 5];
const PICTURES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp' } as const;

type Run = { -readonly [Key in 'bold' | 'italics' | 'strike' | 'highlight' | 'font' | 'superScript']?: IRunOptions[Key] };
type Block = Paragraph | Table;
const inside = (token: Token): Token[] => ('tokens' in token ? (token.tokens ?? []) : []);

export async function toDocx(input: ExportInput): Promise<Uint8Array> {
  const lists: { reference: string; isOrdered: boolean }[] = [];
  const sections = await Promise.all(
    input.chapters.map(async ({ markdown }, chapter) => {
      const { markdown: text, pictures } = prepare(markdown);
      const assets = await Promise.all(pictures.map(({ target }) => input.readAsset(target, chapter)));
      return new Writer(pictures, assets, lists).blocks(createMarked().lexer(text));
    }),
  );
  const document = new Document({
    title: input.title,
    ...(input.author && { creator: input.author }),
    styles: { default: { document: { run: { font: FONT, size: 21 }, paragraph: { spacing: { after: 140, line: 320 } } } } },
    numbering: {
      config: lists.map(({ reference, isOrdered }) => ({
        reference,
        levels: DEPTHS.map((level) => ({ level, format: isOrdered ? LevelFormat.DECIMAL : LevelFormat.BULLET, text: isOrdered ? `%${level + 1}.` : '•', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 420 * (level + 1), hanging: 320 } } } })),
      })),
    },
    sections: sections.map((children) => ({ children })),
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}

class Writer {
  constructor(
    private readonly pictures: readonly Picture[],
    private readonly assets: readonly (ExportAsset | null)[],
    private readonly lists: { reference: string; isOrdered: boolean }[],
  ) {}

  blocks(tokens: readonly Token[], around: IParagraphOptions = {}): Block[] {
    return tokens.flatMap((token): Block[] => this.block(token, around));
  }

  private block(token: Token, around: IParagraphOptions): Block[] {
    const paragraph = (children: ParagraphChild[], options: IParagraphOptions = {}) => new Paragraph({ ...around, ...options, children });
    switch (token.type) {
      case 'heading':
        return [paragraph(this.inline(token.tokens ?? []), { heading: HEADINGS[(token as Tokens.Heading).depth - 1] })];
      case 'paragraph':
      case 'text':
        return [paragraph(this.inline(inside(token).length > 0 ? inside(token) : [token]))];
      case 'blockquote':
        return this.blocks(token.tokens ?? [], { ...around, indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'D0D7DE', space: 10 } } });
      case 'code':
        return [paragraph((token as Tokens.Code).text.split('\n').map((text, index) => new TextRun({ text, font: 'Consolas', size: 18, ...(index > 0 && { break: 1 }) })), { shading: { type: ShadingType.CLEAR, fill: 'F6F8FA' } })];
      case 'math':
        return [paragraph(this.inline([token]), { alignment: AlignmentType.CENTER })];
      case 'hr':
        return [paragraph([], { border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D0D7DE', space: 1 } } })];
      case 'list':
        return this.list(token as Tokens.List, 0, around);
      case 'table':
        return [this.table(token as Tokens.Table)];
      case 'html': {
        // 칸을 합친 표. 글만 줄마다 남긴다
        const rows = (token as Tokens.HTML).text.split(/<\/tr>/i).map((row) => row.split(/<\/t[dh]>/i).map((cell) => cell.replace(/<[^>]+>/g, '').trim()).filter(Boolean).join('\t'));
        return rows.filter(Boolean).map((text) => paragraph([new TextRun(text)]));
      }
      default:
        return [];
    }
  }

  private list(list: Tokens.List, depth: number, around: IParagraphOptions, parent?: string): Block[] {
    // 번호는 목록마다 1부터 다시 센다
    const reference = parent ?? `list-${this.lists.push({ reference: `list-${this.lists.length + 1}`, isOrdered: list.ordered })}`;
    return list.items.flatMap((item) =>
      item.tokens.flatMap((token, index): Block[] => {
        if (token.type === 'list') return this.list(token as Tokens.List, depth + 1, around, (token as Tokens.List).ordered === list.ordered ? reference : undefined);
        if (index > 0 || !['text', 'paragraph'].includes(token.type)) return this.block(token, { ...around, indent: { left: 420 * (depth + 1) } });
        const box = item.task ? [new TextRun(item.checked ? '☑ ' : '☐ ')] : [];
        return [new Paragraph({ ...around, numbering: { reference, level: Math.min(depth, DEPTHS.length - 1) }, spacing: { after: 60 }, children: [...box, ...this.inline(inside(token).length > 0 ? inside(token) : [token])] })];
      }),
    );
  }

  private table({ header, rows }: Tokens.Table): Table {
    const row = (cells: Tokens.TableCell[], isHead: boolean) =>
      new TableRow({ tableHeader: isHead, children: cells.map((cell) => new TableCell({ ...(isHead && { shading: { type: ShadingType.CLEAR, fill: 'F6F8FA' } }), margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ spacing: { after: 0 }, children: this.inline(cell.tokens, isHead ? { bold: true } : {}) })] })) });
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [row(header, true), ...rows.map((cells) => row(cells, false))] });
  }

  private inline(tokens: readonly Token[], given: Run = {}): ParagraphChild[] {
    let style = given;
    return tokens.flatMap((token): ParagraphChild[] => {
      const styled = (more: Run) => this.inline(inside(token), { ...style, ...more });
      switch (token.type) {
        case 'strong': return styled({ bold: true });
        case 'em': return styled({ italics: true });
        case 'del': return styled({ strike: true });
        case 'highlight': return styled({ highlight: 'yellow' });
        case 'codespan': return [new TextRun({ ...style, text: (token as Tokens.Codespan).text, font: 'Consolas' })];
        case 'br': return [new TextRun({ break: 1 })];
        case 'link': return isSafeLink((token as Tokens.Link).href) ? [new ExternalHyperlink({ link: (token as Tokens.Link).href, children: [new TextRun({ ...style, text: plainOf(inside(token)), style: 'Hyperlink' })] })] : styled({});
        case 'image': return [this.picture(token as Tokens.Image)];
        case 'math': return [new TextRun({ ...style, text: String((token as Tokens.Generic)['text']), italics: true, font: 'Cambria Math' })];
        case 'html':
          style = /^<sup>/i.test(token.raw) ? { ...given, superScript: true } : /^<\/sup>/i.test(token.raw) ? given : style;
          return /^<br\s*\/?>$/i.test(token.raw.trim()) ? [new TextRun({ break: 1 })] : [];
        case 'text': if (inside(token).length > 0) return styled({});
        default: return 'text' in token ? [new TextRun({ ...style, text: unescapeHtml(String(token.text)) })] : [];
      }
    });
  }

  private picture({ href, text }: Tokens.Image): ParagraphChild {
    const index = href.startsWith('asset:') ? Number(href.slice(6)) : -1;
    const asset = this.assets[index];
    const type = PICTURES[asset?.type as keyof typeof PICTURES] as (typeof PICTURES)[keyof typeof PICTURES] | undefined;
    if (!asset || !type) return new TextRun({ text: `[${text}]`, color: '8C959F' });
    const { width: natural = WIDEST, height: tall = natural } = asset;
    const width = Math.min(WIDEST, this.pictures[index]!.width ?? natural);
    return new ImageRun({ type, data: asset.bytes, transformation: { width, height: Math.round((width / natural) * tall) }, altText: { name: text, title: text, description: text } });
  }
}
const plainOf = (tokens: readonly Token[]): string => tokens.map((token) => (inside(token).length > 0 ? plainOf(inside(token)) : 'text' in token ? unescapeHtml(String(token.text)) : '')).join('');
const unescapeHtml = (text: string) => text.replace(/&(lt|gt|quot|#39|amp);/g, (_, name: string) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[name]!);
