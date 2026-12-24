import type { Arrow, Item, Lane, NewNode, Sequence, SequenceNode } from './types';

const LANES = '세로줄';
const STEPS = '순서';

const ARROW = /^([^:→]+?)\s*(?:→|->)\s*([^:→]+?)\s*(?::\s*(.*))?$/;
const NAME = /\s*`([^`]+)`\s*$/;
const GROUP = /^\[(.*)\]$/;

/** 그림이 되는 두 줄 */
export const partsOf = (roots: SequenceNode[]): SequenceNode[] =>
  [LANES, STEPS].flatMap((name) => roots.find((node) => node.text.trim() === name) ?? []);

/** 아웃라인을 그림으로 읽는다. 「세로줄」과 「순서」 줄이 없으면 시퀀스 다이어그램이 아니므로 null */
export function readSequence(roots: SequenceNode[]): Sequence | null {
  const [lanesNode, stepsNode] = partsOf(roots);
  if (!lanesNode || !stepsNode) return null;

  const lanes: Lane[] = lanesNode.children.map((node) => ({ id: node.id, name: node.text.trim() }));
  const known = new Set(lanes.map((lane) => lane.name));
  const meet = (name: string) => {
    if (known.has(name)) return;
    known.add(name);
    lanes.push({ id: null, name });
  };

  const read = (node: SequenceNode): Item => {
    const text = node.text.trim();
    const base = { id: node.id, note: node.note ?? '' };
    const arrow = parseArrow(text);
    if (arrow) {
      meet(arrow.from);
      meet(arrow.to);
      return { ...base, ...arrow, kind: 'arrow', details: node.children.map((child) => child.text) };
    }
    const label = GROUP.exec(text)?.[1];
    if (label !== undefined || node.children.length > 0) {
      return { ...base, kind: 'group', label: label ?? text, off: node.isCompleted ?? false, items: node.children.map(read) };
    }
    return { ...base, kind: 'comment', label: text };
  };

  return { lanesId: lanesNode.id, stepsId: stepsNode.id, lanes, items: stepsNode.children.map(read) };
}

/** 화살표를 적은 줄이 아니면 null */
export function parseArrow(text: string): Pick<Arrow, 'from' | 'to' | 'label' | 'name'> | null {
  const arrow = ARROW.exec(text.trim());
  if (!arrow) return null;
  const [, from, to, rest = ''] = arrow;
  return { from, to, name: NAME.exec(rest)?.[1] ?? '', label: rest.replace(NAME, '').trim() };
}

export function formatArrow({ from, to, label, name }: Pick<Arrow, 'from' | 'to' | 'label' | 'name'>): string {
  return `${from} → ${to} : ${[oneLine(label), name.trim() && `\`${name.trim().replaceAll('`', '')}\``].filter(Boolean).join(' ')}`.trim();
}

export const formatGroup = (label: string): string => `[${oneLine(label)}]`;

/** 화살표 글과 헷갈리는 글자를 뺀다 */
export const laneName = (name: string): string => oneLine(name.replace(/->|[:→]/g, ' '));

export const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 새 파일의 내용 */
export const newSequence = (lanes: string[]): NewNode[] => [{ text: LANES, children: lanes.map((text) => ({ text })) }, { text: STEPS }];

/** 묶음 안까지 모두 */
export function flatten(items: Item[]): Item[] {
  return items.flatMap((item) => (item.kind === 'group' ? [item, ...flatten(item.items)] : [item]));
}
