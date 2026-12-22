import { createImageBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { inlineImage, StoredImage } from './Image';

/** 이미지. 블록은 BlockNote의 것이다. 이름은 설명(alt), 캡션은 제목(title)으로 저장한다. 너비는 적을 표기가 없어 저장하지 않는다 */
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
        return [{ type: 'image', props: { url: src, name: alt, caption: title } }];
      },
    },
    write: { image: ({ props }) => ({ type: 'paragraph', content: [{ type: 'image', attrs: { src: props?.url, alt: props?.name, title: props?.caption } }] }) },
  },
};
