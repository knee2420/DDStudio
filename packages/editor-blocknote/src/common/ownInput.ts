import { createExtension } from '@blocknote/core';
import { Plugin } from '@tiptap/pm/state';
import { findOwnInput } from './blockHandoff';

/** ProseMirror가 받으면 블록을 고르거나, 고치거나, 고른 블록을 담는 일. 놓는 일(drop)은 블록을 옮기는 것이라 그대로 둔다 */
const EVENTS = ['mousedown', 'keydown', 'keypress', 'keyup', 'beforeinput', 'copy', 'cut', 'paste', 'dragstart'] as const;

/** 안에서 직접 조작하는 자리(OWN_INPUT)의 일을 편집기가 가로채지 않게 한다. 블록마다 따로 막지 않는다 */
export const ownInput = createExtension({
  key: 'ownInput',
  prosemirrorPlugins: [
    new Plugin({
      props: { handleDOMEvents: Object.fromEntries(EVENTS.map((type) => [type, ({ dom }: { dom: HTMLElement }, event: Event) => findOwnInput(event.target, dom) !== null])) },
    }),
  ],
});
