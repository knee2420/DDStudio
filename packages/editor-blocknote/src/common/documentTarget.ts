import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { typeOf } from './blocks';

/**
 * 문서 안의 자리를 글로 가리킨다. 위치 숫자는 한 글자만 고쳐도 어긋나서 에이전트가 쓰기 어렵다.
 * 함께 적으면 모두 맞는 곳을 찾고, 아무것도 없으면 문서 전체다.
 */
export interface DocumentTarget {
  /** 제목. 그 제목부터 같은 단계의 다음 제목 앞까지 */
  heading?: string;
  /** 본문에 있는 글자. 한 블록 안에서 찾는다 */
  quote?: string;
  /** 블록이나 문장 안의 것의 이름 (`table`, `callout`, `mention` 등). quote를 함께 적으면 그 글자가 든 것만 찾는다. 겹쳐 있으면 바깥 것이다 */
  node?: string;
}

export interface DocumentRange {
  from: number;
  to: number;
}

/** 이미지나 멘션처럼 글자가 아닌 것의 자리. 위치와 글자 수를 맞춘다 */
const LEAF = '\ufffc';

export const blockText = (block: ProseMirrorNode): string => block.textBetween(0, block.content.size, undefined, LEAF);

/** 가리키는 자리를 모두 찾는다. quote는 서식 표기를 뺀 글자다 */
export function findTargets(doc: ProseMirrorNode, { heading, quote, node }: DocumentTarget): DocumentRange[] {
  const sections = heading === undefined ? [{ from: 1, to: doc.content.size - 1 }] : findSections(doc, heading);
  if (node !== undefined) return sections.flatMap((section) => findNodes(doc, section, node, quote));
  return quote === undefined ? sections : sections.flatMap((section) => findQuotes(doc, section, quote));
}

const headingText = (text: string) => text.replace(/^#+\s+/, '').replace(/[*_`]/g, '').trim();

function findSections(doc: ProseMirrorNode, heading: string): DocumentRange[] {
  const found: DocumentRange[] = [];
  doc.descendants((block, pos, parent, index) => {
    if (typeOf(block) !== 'heading' || block.type.name !== 'blockContainer' || headingText(block.firstChild!.textContent) !== headingText(heading)) return;
    const { level } = block.firstChild!.attrs;
    let to = pos + block.nodeSize;
    for (let i = index + 1; i < parent!.childCount; i += 1) {
      const next = parent!.child(i);
      if (typeOf(next) === 'heading' && next.firstChild!.attrs.level <= level) break;
      to += next.nodeSize;
    }
    found.push({ from: pos, to });
  });
  return found;
}

/** 블록이면 하위 블록까지, 문장 안의 것이면 그것만 */
function findNodes(doc: ProseMirrorNode, section: DocumentRange, name: string, quote?: string): DocumentRange[] {
  const found: DocumentRange[] = [];
  doc.nodesBetween(section.from, section.to, (node, pos) => {
    if (node.isText || typeOf(node) !== name) return true;
    const range = { from: pos, to: pos + node.nodeSize };
    if (quote === undefined || findQuotes(doc, range, quote).length > 0) found.push(range);
    return false;
  });
  return found;
}

function findQuotes(doc: ProseMirrorNode, section: DocumentRange, quote: string): DocumentRange[] {
  const found: DocumentRange[] = [];
  if (!quote) return found;
  doc.nodesBetween(section.from, section.to, (node, pos) => {
    if (!node.isTextblock) return;
    const text = blockText(node);
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + quote.length)) {
      found.push({ from: pos + 1 + at, to: pos + 1 + at + quote.length });
    }
  });
  return found;
}
