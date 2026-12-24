import type { Arrow, Call, Item, Lane, Line, NewNode, Sequence, SequenceNode } from './types';

const LANES = '세로줄';
const STEPS = '순서';
export const USES = '부르는 법';

const ARROW = /^([^:→]+?)\s*(?:→|->)\s*([^:→]+?)\s*(?::\s*(.*))?$/;
const NAME = /\s*`([^`]+)`\s*$/;
const GROUP = /^\[(.*)\]$/;
const CALL = /^\[부르기\s*:\s*(.+)\]\s*(?:`([^`]*)`)?$/;
const LINE = /^(주는 것|받는 것|여기서만)\s*:\s*(.*)$/;
const FIELDS = { give: '주는 것', take: '받는 것', only: '여기서만' } as const;

const rootOf = (roots: SequenceNode[], name: string) => roots.find((node) => node.text.trim() === name);

/** 그림이 되는 줄. 세로줄, 순서, 있으면 부르는 법. 앞의 둘이 다 있지 않으면 빈 배열 */
export function partsOf(roots: SequenceNode[]): SequenceNode[] {
  const [lanes, steps, uses] = [LANES, STEPS, USES].map((name) => rootOf(roots, name));
  return lanes && steps ? [lanes, steps, ...(uses ? [uses] : [])] : [];
}

/** 아웃라인을 그림으로 읽는다. 「세로줄」과 「순서」 줄이 없으면 시퀀스 다이어그램이 아니므로 null */
export function readSequence(roots: SequenceNode[]): Sequence | null {
  const [lanesNode, stepsNode, usesNode] = partsOf(roots);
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
    const call = parseCall(text);
    if (call) return { ...base, ...call, kind: 'call', lines: readLines(node.children) };
    const label = GROUP.exec(text)?.[1];
    if (label !== undefined || node.children.length > 0) {
      return { ...base, kind: 'group', label: label ?? text, off: node.isCompleted ?? false, items: node.children.map(read) };
    }
    return { ...base, kind: 'comment', label: text };
  };

  return { lanesId: lanesNode.id, stepsId: stepsNode.id, lanes, items: stepsNode.children.map(read), uses: usesNode ? { id: usesNode.id, lines: readLines(usesNode.children) } : null };
}

/** 부르는 줄이 아니면 null */
export function parseCall(text: string): Pick<Call, 'label' | 'ref'> | null {
  const call = CALL.exec(text.trim());
  return call && { label: call[1].trim(), ref: call[2]?.trim() ?? '' };
}

export const formatCall = ({ label, ref }: Pick<Call, 'label' | 'ref'>): string => `[부르기 : ${oneLine(label)}]${ref && ` \`${ref}\``}`;

/** 앞머리가 없는 줄은 「여기서만」으로 본다 */
export const readLines = (nodes: SequenceNode[]): Line[] =>
  nodes.map(({ id, text }) => {
    const line = LINE.exec(text.trim());
    const field = line?.[1] === FIELDS.give ? 'give' : line?.[1] === FIELDS.take ? 'take' : 'only';
    return { id, field, text: line?.[2] ?? text.trim() };
  });

export const formatLine = (field: Line['field'], text: string): string => `${FIELDS[field]} : ${oneLine(text)}`;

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

const FRAME = /^(반복|고르기)\s*(?::\s*(.*))?$/;

/** 차례대로 한 번 지나가는 보통 묶음이 아닌 것. 예) [반복 : 다 됐다고 볼 때까지] */
export function frameOf(label: string): { kind: 'loop' | 'choice'; name: string; rule: string } | null {
  const frame = FRAME.exec(label.trim());
  return frame && { kind: frame[1] === '반복' ? 'loop' : 'choice', name: frame[1], rule: frame[2] ?? '' };
}

/** 화살표 글과 헷갈리는 글자를 뺀다 */
export const laneName = (name: string): string => oneLine(name.replace(/->|[:→]/g, ' '));

export const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 새 파일의 내용 */
export const newSequence = (lanes: string[]): NewNode[] => [{ text: LANES, children: lanes.map((text) => ({ text })) }, { text: STEPS }];

/** 묶음 안까지 모두 */
export function flatten(items: Item[]): Item[] {
  return items.flatMap((item) => (item.kind === 'group' ? [item, ...flatten(item.items)] : [item]));
}
