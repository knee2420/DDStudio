import { createExtension, type BlockConfig } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { bodyKeyboard } from '../../../common/blockSpec';
import { containerBlock } from '../../../common/markdown/tiptapNotation';

/** 콜아웃 종류. 그 밖의 종류는 이름을 지키고 note 모양으로 보여 준다 */
export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const;

/** 콜아웃. 첫 문단이 블록의 글이고 나머지는 하위 블록이다 */
export const calloutConfig = { type: 'callout', propSchema: { type: { default: 'note' }, title: { default: '' } }, content: 'inline' } as const satisfies BlockConfig;
export const calloutRules = { meta: { defining: true }, experimental_keyboard: bodyKeyboard };

/** `[!tip] `처럼 치면 콜아웃이 된다 */
export const calloutInput = createExtension({
  key: 'calloutInput',
  inputRules: [{ find: new RegExp(`^\\[!(${CALLOUT_TYPES.join('|')})\\]\\s$`, 'i'), replace: ({ match }) => ({ type: 'callout', props: { type: match[1].toLowerCase() } }) }],
});

/** `:::callout {type="note" title="제목"}` … `:::` */
export const StoredCallout = Node.create({ name: 'callout', ...containerBlock('callout', ['type', 'title']) });
