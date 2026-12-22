import { mergeAttributes, Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 동영상 파일. `:::video {src="파일.mp4"} :::`. YouTube는 Youtube.ts가 맡는다 */
export const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: { default: null } }),
  parseHTML: () => [{ tag: 'video[src]' }],
  renderHTML: ({ HTMLAttributes }) => ['video', mergeAttributes({ controls: '' }, HTMLAttributes)],
  ...atomBlock('video', ['src']),
});
