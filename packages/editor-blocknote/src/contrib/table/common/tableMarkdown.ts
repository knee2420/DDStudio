import type { JSONContent, MarkdownRendererHelpers, MarkdownToken, MarkdownTokenizer } from '@tiptap/core';

/**
 * 표의 저장 표기.
 * - Markdown 표로 나타낼 수 있으면 Markdown 표로 쓴다.
 * - 헤더 열, 셀 병합, 셀 색, 여러 블록이 든 셀처럼 나타낼 수 없으면 HTML 표로 쓴다.
 *   셀 안은 Markdown 그대로여서(앞뒤 빈 줄) GitHub에서도 표로 보인다.
 */
export function renderTable(table: JSONContent, helpers: MarkdownRendererHelpers): string {
  return isMarkdownTable(table) ? renderPipes(table, helpers) : renderHtml(table, helpers);
}

const cellsOf = (row: JSONContent) => row.content ?? [];

function isMarkdownTable(table: JSONContent): boolean {
  const rows = table.content ?? [];
  return rows.every((row, rowIndex) =>
    cellsOf(row).every((cell, column) => {
      const { colspan = 1, rowspan = 1, color, align } = cell.attrs ?? {};
      const header = cell.type === 'tableHeader';
      const headerAlign = cellsOf(rows[0])[column]?.attrs?.align ?? null;
      return (
        colspan === 1 &&
        rowspan === 1 &&
        !color &&
        header === (rowIndex === 0) &&
        // Markdown 표의 맞춤은 열 단위다
        (align ?? null) === headerAlign &&
        cell.content?.length === 1 &&
        cell.content[0].type === 'paragraph'
      );
    }),
  );
}

const DIVIDERS: Record<string, string> = { left: ':--', center: ':-:', right: '--:' };

function renderPipes(table: JSONContent, helpers: MarkdownRendererHelpers): string {
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const [head, ...body] = (table.content ?? []).map((row) =>
    cellsOf(row).map((cell) =>
      helpers
        .renderChildren(cell.content?.[0].content ?? [])
        .replace(/ *\\?\n/g, '<br>')
        .replace(/\\.|\|/g, (found) => (found === '|' ? '\\|' : found))
        .trim(),
    ),
  );
  const dividers = cellsOf(table.content![0]).map((cell) => DIVIDERS[cell.attrs?.align] ?? '---');
  return [head, dividers, ...body].map(line).join('\n');
}

function renderHtml(table: JSONContent, helpers: MarkdownRendererHelpers): string {
  const lines = ['<table>'];
  (table.content ?? []).forEach((row, rowIndex) => {
    lines.push('<tr>');
    for (const cell of cellsOf(row)) {
      const { colspan = 1, rowspan = 1, color, align } = cell.attrs ?? {};
      const tag = cell.type === 'tableHeader' ? 'th' : 'td';
      const attrs = [
        tag === 'th' && rowIndex > 0 && 'scope="row"',
        colspan > 1 && `colspan="${colspan}"`,
        rowspan > 1 && `rowspan="${rowspan}"`,
        align && `align="${align}"`,
        color && `data-color="${color}"`,
      ].filter(Boolean);
      const content = helpers.renderChildren(cell.content ?? [], '\n\n').trim();
      lines.push(`<${[tag, ...attrs].join(' ')}>`, ...(content ? ['', content, ''] : []), `</${tag}>`);
    }
    lines.push('</tr>');
  });
  return [...lines, '</table>'].join('\n');
}

const CELL = /^<(td|th)((?: [a-z-]+="[^"]*")*)>\n([\s\S]*?)^<\/\1>\n/m;

/** 우리가 쓴 모양의 HTML 표만 표로 읽는다. 그 밖의 HTML 표는 원문으로 남는다 */
export const htmlTableTokenizer: MarkdownTokenizer = {
  name: 'htmlTable',
  level: 'block',
  start: (src) => src.search(/(?<=\n)<table>\n<tr>/),
  tokenize: (src, _tokens, lexer) => {
    if (!src.startsWith('<table>\n<tr>\n')) return undefined;
    let rest = src.slice('<table>\n'.length);
    const rows: MarkdownToken[] = [];
    while (rest.startsWith('<tr>\n')) {
      rest = rest.slice('<tr>\n'.length);
      const cells: MarkdownToken[] = [];
      for (let cell = CELL.exec(rest); cell?.index === 0; cell = CELL.exec(rest)) {
        const [raw, tag, attrs, content] = cell;
        cells.push({ type: 'htmlCell', header: tag === 'th', attrs: parseCellAttrs(attrs), tokens: lexer.blockTokens(content.replace(/^\n+/, '')) });
        rest = rest.slice(raw.length);
      }
      if (cells.length === 0 || !rest.startsWith('</tr>\n')) return undefined;
      rest = rest.slice('</tr>\n'.length);
      rows.push({ type: 'htmlRow', cells });
    }
    const end = /^<\/table>[ \t]*(?:\n+|$)/.exec(rest);
    if (!end) return undefined;
    return { type: 'htmlTable', raw: src.slice(0, src.length - rest.length + end[0].length), rows };
  },
};

function parseCellAttrs(source: string) {
  const read = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(source)?.[1];
  return {
    colspan: Number(read('colspan') ?? 1),
    rowspan: Number(read('rowspan') ?? 1),
    align: read('align') ?? null,
    color: read('data-color') ?? null,
  };
}
