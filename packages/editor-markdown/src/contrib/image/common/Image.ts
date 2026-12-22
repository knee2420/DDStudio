import type { MarkdownExtensionSpec } from '@tiptap/core';
import { Image as TiptapImage } from '@tiptap/extension-image';

const tiptapMarkdown = TiptapImage.config.renderMarkdown as NonNullable<MarkdownExtensionSpec['renderMarkdown']>;

/** 이미지. `![설명](주소 "제목")` (Tiptap의 이미지). Markdown처럼 문장 안에도 들어간다 */
export const Image = TiptapImage.extend({
  // Tiptap은 띄어쓰기나 괄호가 든 주소, 대괄호가 든 설명을 그대로 적어서 다시 읽을 때 깨진다
  renderMarkdown: (node, ...rest) => {
    const { src, alt } = node.attrs ?? {};
    const attrs = { ...node.attrs, src: /[\s()]/.test(src ?? '') ? `<${src}>` : src, alt: alt?.replace(/[\\[\]]/g, '\\$&') };
    return tiptapMarkdown({ ...node, attrs }, ...rest);
  },
}).configure({ inline: true });
