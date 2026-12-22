import { Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 웹 페이지를 문서 안에 띄운다. `:::embed {url="…"} :::` */
export const Embed = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ url: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-embed]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', { ...HTMLAttributes, 'data-embed': '' }],
  ...atomBlock('embed', ['url']),
});
