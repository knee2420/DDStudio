import type { BlockConfig } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 북마크 */
export const bookmarkConfig = { type: 'bookmark', propSchema: { url: { default: '' }, title: { default: '' }, description: { default: '' } }, content: 'none' } as const satisfies BlockConfig;

/** 웹 페이지를 문서 안에 띄운다 */
export const embedConfig = { type: 'embed', propSchema: { url: { default: '' } }, content: 'none' } as const satisfies BlockConfig;

/** `:::bookmark {url="…" title="…" description="…"} :::` */
export const StoredBookmark = Node.create({ name: 'bookmark', ...atomBlock('bookmark', ['url', 'title', 'description']) });
/** `:::embed {url="…"} :::` */
export const StoredEmbed = Node.create({ name: 'embed', ...atomBlock('embed', ['url']) });
