import { createInlineContentSpec } from '@blocknote/core';
import type { MarkdownExtensionSpec } from '@tiptap/core';
import { Image as TiptapImage } from '@tiptap/extension-image';
import type { DocumentEditor } from '../../../common/DocumentEditor';

/** 문장 안의 이미지. Markdown의 이미지는 문장 안에도 들어간다. 혼자 있는 이미지는 블록으로 읽는다 */
export const inlineImage = createInlineContentSpec(
  { type: 'inlineImage', propSchema: { src: { default: '' }, alt: { default: '' }, title: { default: '' } }, content: 'none' } as const,
  {
    render: ({ props }, _update, editor) => {
      const dom = document.createElement('img');
      dom.className = 'dd-inline-image';
      dom.src = (editor as unknown as DocumentEditor).services.resolveFile?.(props.src) ?? props.src;
      dom.alt = props.alt;
      dom.title = props.title;
      return { dom };
    },
  },
);

const tiptapMarkdown = TiptapImage.config.renderMarkdown as NonNullable<MarkdownExtensionSpec['renderMarkdown']>;

/** 저장 표기. `![설명](주소 "제목")` (Tiptap의 이미지) */
export const StoredImage = TiptapImage.extend({
  // Tiptap은 띄어쓰기나 괄호가 든 주소, 대괄호가 든 설명을 그대로 적어서 다시 읽을 때 깨진다
  renderMarkdown: (node, ...rest) => {
    const { src, alt } = node.attrs ?? {};
    const attrs = { ...node.attrs, src: /[\s()]/.test(src ?? '') ? `<${src}>` : src, alt: alt?.replace(/[\\[\]]/g, '\\$&') };
    return tiptapMarkdown({ ...node, attrs }, ...rest);
  },
}).configure({ inline: true });
