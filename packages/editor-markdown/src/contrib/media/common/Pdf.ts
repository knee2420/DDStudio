import { mergeAttributes, Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** PDF. `:::pdf {src="파일.pdf"} :::` */
export const Pdf = Node.create({
  name: 'pdf',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: null } }),
  parseHTML: () => [{ tag: 'div[data-pdf]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-pdf': '' }, HTMLAttributes)],
  ...atomBlock('pdf', ['src']),
});
