import { createExtension, type BlockConfig } from '@blocknote/core';
import { Node, type JSONContent } from '@tiptap/core';
import { bodyKeyboard } from '../../../common/blockSpec';
import type { BlockShape, Reading, Writing } from '../../../common/markdown/blockShape';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

/** 콜아웃 종류. 그 밖의 종류는 이름을 지키고 note 모양으로 보여 준다 */
export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const;

/** 콜아웃. 첫 문단이 블록의 글이고 나머지는 하위 블록이다. short는 파일에 `> [!note]`로 적혀 있던 머리글이다 */
export const calloutConfig = { type: 'callout', propSchema: { type: { default: 'note' }, title: { default: '' }, short: { default: '' } }, content: 'inline' } as const satisfies BlockConfig;
export const calloutRules = { meta: { defining: true }, experimental_keyboard: bodyKeyboard };

/** `[!tip] `처럼 치면 콜아웃이 된다 */
export const calloutInput = createExtension({
  key: 'calloutInput',
  inputRules: [{ find: new RegExp(`^\\[!(${CALLOUT_TYPES.join('|')})\\]\\s$`, 'i'), replace: ({ match }) => ({ type: 'callout', props: { type: match[1].toLowerCase() } }) }],
});

/** `:::callout {type="note" title="제목"}` … `:::` */
export const StoredCallout = Node.create({ name: 'callout', ...containerBlock('callout', ['type', 'title']) });

const QUOTED = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/;

/** 다른 편집기가 적은 `> [!note] 제목`. 콜아웃이 아니면 null */
export function readQuotedCallout(quote: JSONContent, to: Reading): BlockShape[] | null {
  const [head, ...rest] = quote.content ?? [];
  const [line, ...after] = head?.type === 'paragraph' ? (head.content ?? []) : [];
  if (line?.type !== 'text') return null;
  const [first = '', ...below] = line.text!.split('\n');
  // 제목에 서식이 있으면 글자를 잃으므로 인용으로 둔다
  const isWhole = below.length > 0 || after.length === 0 || after[0].type === 'hardBreak';
  const match = isWhole && !line.marks?.length ? QUOTED.exec(first) : null;
  if (!match) return null;
  const left = [...(below.length > 0 ? [{ ...line, text: below.join('\n') }] : []), ...(after[0]?.type === 'hardBreak' ? after.slice(1) : after)];
  const body = [...(left.length > 0 ? [{ ...head, content: left }] : []), ...rest];
  return [{ type: 'callout', props: { type: match[1], title: match[3], short: `[!${match[1]}]${match[2]}` }, ...to.body(body) }];
}

export function writeQuotedCallout({ props = {}, ...block }: BlockShape, to: Writing): JSONContent {
  const { type, title, short } = props as Record<string, string>;
  const [head, ...rest] = to.body({ ...block, type: 'callout' });
  const mark = `[!${type}]${/[+-]$/.exec(short)?.[0] ?? ''}${title ? ` ${title}` : ''}`;
  const raw = { type: 'text', text: mark, marks: [{ type: 'rawInline' }] };
  const isText = head?.type === 'paragraph';
  const isEmpty = isText && !head.content?.length;
  return { type: 'blockquote', content: [{ type: 'paragraph', content: [raw, ...(isText && !isEmpty ? [{ type: 'text', text: '\n' }, ...head.content!] : [])] }, ...(isText ? [] : head ? [head] : []), ...rest] };
}
