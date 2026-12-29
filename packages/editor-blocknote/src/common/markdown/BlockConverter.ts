import type { BlockSpecs } from '@blocknote/core';
import type { JSONContent } from '@tiptap/core';
import type { BlockShape, Reading, StorageRules, Writing } from './blockShape';

/** 이어지면 한 목록으로 묶는 저장 노드 */
export const LISTS = ['bulletList', 'orderedList', 'taskList'];

/** 하위 블록을 적을 표기가 있는 블록. BlockNote는 어느 블록 아래에나 들여 쓸 수 있어서, 나머지는 바로 아래에 이어 적는다 */
const PARENTS = ['bulletListItem', 'numberedListItem', 'checkListItem', 'quote', 'callout', 'footnote', 'toggleListItem'];

/** 저장 모양(Tiptap의 Markdown 노드)과 편집기 문서(BlockNote의 노드)를 서로 옮긴다 */
export class BlockConverter {
  private readonly reading: Reading;
  private readonly writing: Writing;
  /** 편집기 이름 → 저장 이름 */
  private readonly storedInlineNames: Map<string, string>;

  constructor(
    private readonly blocks: BlockSpecs,
    private readonly rules: StorageRules[],
    markdown: Reading['markdown'],
  ) {
    this.storedInlineNames = new Map(rules.flatMap(({ inlineNames = {} }) => Object.entries(inlineNames).map(([stored, name]) => [name, stored])));
    this.reading = {
      blocks: (nodes = []) => nodes.flatMap((node) => this.readBlock(node)),
      inline: (nodes = []) => nodes.map((node) => this.readInline(node)),
      body: (nodes = []) => {
        const [first, ...rest] = nodes;
        return first?.type === 'paragraph'
          ? { content: this.reading.inline(first.content), children: this.reading.blocks(rest) }
          : { content: [], children: this.reading.blocks(nodes) };
      },
      markdown,
    };
    this.writing = {
      blocks: (shapes = []) => joinLists(shapes.flatMap((shape) => this.writeBlock(shape))),
      inline: (nodes = []) => nodes.map((node) => this.writeInline(node)),
      body: ({ content = [], children = [] }) => {
        const rest = this.writing.blocks(children);
        // 제목이나 목록으로 시작하면 앞에 빈 글을 적지 않는다
        return content.length === 0 && rest.length > 0 ? rest : [paragraph(this.writing.inline(content)), ...rest];
      },
    };
  }

  /** 저장 모양의 문서 → 편집기 문서 */
  read({ attrs, content }: JSONContent): JSONContent {
    const blocks = this.reading.blocks(content);
    // 문서에는 블록이 하나는 있어야 한다
    return { type: 'doc', ...(attrs && { attrs }), content: [group(blocks.length > 0 ? blocks : [{ type: 'paragraph' }], (shape) => this.toNode(shape))] };
  }

  /** 편집기 문서나 그 안의 블록들 → 저장 모양 */
  write(nodes: JSONContent[]): JSONContent[] {
    return this.writing.blocks(nodes.flatMap((node) => this.toShapes(node)));
  }

  writeInline(node: JSONContent): JSONContent {
    return { ...node, type: this.storedInlineNames.get(node.type!) ?? node.type };
  }

  private readBlock(node: JSONContent): BlockShape[] {
    for (const { read } of this.rules) {
      const shapes = read?.[node.type!]?.(node, this.reading);
      if (shapes) return shapes;
    }
    const { type, attrs: props, content } = node;
    const config = this.blocks[type!]?.config;
    // 켜지 않은 기능의 노드는 저장 표기도 없어서 여기까지 오지 않는다
    if (!config) return this.reading.blocks(content);
    if (config.content === 'none') return [{ type: type!, props, children: this.reading.blocks(content) }];
    return [{ type: type!, props, content: this.reading.inline(content) }];
  }

  private readInline(node: JSONContent): JSONContent {
    const name = this.rules.map(({ inlineNames }) => inlineNames?.[node.type!]).find(Boolean) ?? node.type;
    return { ...node, type: name, ...(node.attrs && { attrs: withoutEmpty(node.attrs) }) };
  }

  private writeBlock(shape: BlockShape): JSONContent[] {
    const { type, children } = shape;
    const holds = PARENTS.includes(type) || this.isLayout(type);
    return [this.writeAlone(shape), ...(holds ? [] : this.writing.blocks(children))];
  }

  private writeAlone(shape: BlockShape): JSONContent {
    for (const { write } of this.rules) {
      const rule = write?.[shape.type];
      if (rule) return rule(shape, this.writing);
    }
    const { type, props: attrs, content, children } = shape;
    if (this.isLayout(type)) return { type, attrs, content: this.writing.blocks(children) };
    return { type, attrs, content: this.writing.inline(content) };
  }

  private isLayout(type: string): boolean {
    return this.blocks[type]?.config.layoutOnly === true;
  }

  private toNode({ type, props = {}, content = [], children = [] }: BlockShape): JSONContent {
    const id = crypto.randomUUID();
    const toNode = (shape: BlockShape) => this.toNode(shape);
    if (this.isLayout(type)) return { type, attrs: { ...withoutEmpty(props), id }, content: children.map(toNode) };
    return {
      type: 'blockContainer',
      attrs: { id },
      content: [{ type, attrs: withoutEmpty(props), ...(content.length > 0 && { content }) }, ...(children.length > 0 ? [group(children, toNode)] : [])],
    };
  }

  private toShapes({ type, attrs, content = [] }: JSONContent): BlockShape[] {
    const inside = (nodes: JSONContent[]) => nodes.flatMap((node) => this.toShapes(node));
    if (type === 'blockGroup') return inside(content);
    if (type === 'blockContainer') {
      const [block, children] = content;
      return [{ type: block.type!, props: block.attrs, content: block.content, children: inside(children?.content ?? []) }];
    }
    if (this.isLayout(type!)) return [{ type: type!, props: attrs, children: inside(content) }];
    // 상자 없이 받은 글이나 블록의 내용
    return [{ type: type!, props: attrs, content }];
  }
}

export const paragraph = (content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });

const group = (shapes: BlockShape[], toNode: (shape: BlockShape) => JSONContent): JSONContent => ({ type: 'blockGroup', content: shapes.map(toNode) });

/** 비어 있는 속성은 빼서 블록이 정한 처음 값을 쓰게 한다 */
const withoutEmpty = (attrs: Record<string, unknown>) => Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== null && value !== undefined));

/** 항목마다 만든 목록을 하나로 잇는다. 시작 번호가 적힌 항목은 새 목록이다 */
function joinLists(nodes: JSONContent[]): JSONContent[] {
  const joined: JSONContent[] = [];
  for (const node of nodes) {
    const last = joined.at(-1);
    if (last && LISTS.includes(node.type!) && last.type === node.type && !node.attrs?.start) joined[joined.length - 1] = { ...last, content: [...last.content!, ...node.content!] };
    else joined.push(node);
  }
  return joined;
}
