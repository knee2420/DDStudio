import { Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 북마크. `:::bookmark {url="…" title="…" description="…"} :::` */
export const Bookmark = Node.create({
  name: 'bookmark',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ url: { default: '' }, title: { default: '' }, description: { default: '' } }),
  parseHTML: () => [{ tag: 'a[data-bookmark]', priority: 60 }],
  renderHTML: ({ HTMLAttributes, node }) => ['a', { ...HTMLAttributes, 'data-bookmark': '', href: node.attrs.url }, node.attrs.title || node.attrs.url],
  ...atomBlock('bookmark', ['url', 'title', 'description']),
});
