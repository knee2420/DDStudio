import { createImageBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { inlineImage, StoredImage } from './Image';

function splitAltWidth(raw: unknown): { name: string | undefined; previewWidth: number | undefined } {
  const text = typeof raw === 'string' ? raw : undefined;
  if (!text) return { name: text, previewWidth: undefined };
  const match = /^(.*?)\|(\d+)$/.exec(text);
  if (!match) return { name: text, previewWidth: undefined };
  const width = Number(match[2]);
  return Number.isFinite(width) && width > 0 ? { name: match[1] ?? '', previewWidth: width } : { name: text, previewWidth: undefined };
}

/** 이미지. 블록은 BlockNote의 것이다. 이름과 너비(`이름|너비`)는 alt에, 캡션은 title로 저장한다 */
export const image: Contribution = {
  name: 'image',
  blocks: { image: createImageBlockSpec() },
  inlineContents: { inlineImage },
  storage: [StoredImage],
  storageRules: {
    inlineNames: { image: 'inlineImage' },
    read: {
      paragraph: ({ content = [] }) => {
        const [only, ...rest] = content;
        if (only?.type !== 'image' || rest.length > 0 || only.marks?.length) return null;
        const { src, alt, title } = only.attrs ?? {};
        const { name, previewWidth } = splitAltWidth(alt);
        return [{ type: 'image', props: { url: src, name, caption: title, ...(previewWidth !== undefined && { previewWidth }) } }];
      },
    },
    write: {
      image: ({ props }) => {
        const name = typeof props?.name === 'string' ? props.name : '';
        const width = typeof props?.previewWidth === 'number' && props.previewWidth > 0 ? Math.round(props.previewWidth) : null;
        const alt = width !== null ? `${name}|${width}` : props?.name;
        return { type: 'paragraph', content: [{ type: 'image', attrs: { src: props?.url, alt, title: props?.caption } }] };
      },
    },
  },
};
