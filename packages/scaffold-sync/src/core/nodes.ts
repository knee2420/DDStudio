import type { ScaffoldNode } from '../contract/types';
import { readHeadings } from './headings';

/** 제목을 불릿으로, 본문을 그 노트로. 첫 제목 앞의 글은 돌려주지 않는다 */
export function markdownToNodes(markdown: string, { notes = true }: { notes?: boolean } = {}): ScaffoldNode[] {
  const roots: ScaffoldNode[] = [];
  const byId = new Map<string, ScaffoldNode>();
  for (const { id, title, bodyStart, bodyEnd, parentId } of readHeadings(markdown)) {
    const node: ScaffoldNode = { text: title, note: notes ? markdown.slice(bodyStart, bodyEnd).trim() : '', children: [] };
    byId.set(id, node);
    (parentId === null ? roots : byId.get(parentId)!.children).push(node);
  }
  return roots;
}

export interface ToMarkdownOptions {
  /** 맨 위 불릿의 제목 깊이 */
  level?: number;
  /** 이 깊이부터는 제목이 아니라 목록으로. 맨 위가 1이다 */
  listFrom?: number;
}
/** 불릿을 제목으로. 6단계를 넘거나 listFrom보다 깊으면 목록으로 적는다 */
export function nodesToMarkdown(nodes: readonly ScaffoldNode[], { level = 2, listFrom = Infinity }: ToMarkdownOptions = {}): string {
  const lines: string[] = [];
  const blank = () => void (lines.length > 0 && lines.at(-1) !== '' && lines.push(''));
  const asList = ({ text, note, children }: ScaffoldNode, indent: string) => {
    lines.push(`${indent}- ${text.replace(/\s*\n\s*/g, ' ')}`);
    if (note.trim()) lines.push(...note.trim().split('\n').map((line) => (line.trim() === '' ? '' : `${indent}  ${line}`)));
    children.forEach((child) => asList(child, `${indent}  `));
  };
  const walk = (list: readonly ScaffoldNode[], depth: number) => {
    if (level + depth - 1 > 6 || depth >= listFrom) {
      if (list.length > 0) blank();
      list.forEach((node) => asList(node, ''));
      return;
    }
    for (const { text, note, children } of list) {
      blank();
      lines.push(`${'#'.repeat(level + depth - 1)} ${text.replace(/\s*\n\s*/g, ' ').trim()}`, '');
      if (note.trim()) lines.push(note.trim(), '');
      walk(children, depth + 1);
    }
  };
  walk(nodes, 1);
  return lines.length === 0 ? '' : `${lines.join('\n').trimEnd()}\n`;
}
