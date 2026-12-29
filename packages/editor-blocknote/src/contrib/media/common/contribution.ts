import { createAudioBlockSpec, createVideoBlockSpec } from '@blocknote/core';
import { Audio } from '@tiptap/extension-audio';
import { Youtube } from '@tiptap/extension-youtube';
import { insertFileBlock } from '../../../common/blockActions';
import { addressRules, blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import type { StorageRules } from '../../../common/markdown/blockShape';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { AUDIO_DETAILS, AudioDetails, pdfConfig, pdfRules, StoredPdf, StoredVideo, youtubeConfig } from './Media';

const toNum = (value: unknown): number | undefined => {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value !== '' ? Number(value) : NaN;
  return Number.isFinite(num) && num > 0 ? num : undefined;
};

const pdfStorageRules: StorageRules = {
  read: {
    pdf: ({ attrs: { src, width, height, page } = {} }) => {
      const previewWidth = toNum(width);
      const parsedHeight = toNum(height);
      const parsedPage = toNum(page);
      return [
        {
          type: 'pdf',
          props: {
            url: src,
            ...(previewWidth !== undefined && { previewWidth }),
            ...(parsedHeight !== undefined && { height: parsedHeight }),
            ...(parsedPage !== undefined && { page: parsedPage }),
          },
        },
      ];
    },
  },
  write: {
    pdf: ({ props = {} }) => {
      const width = toNum(props.previewWidth);
      const height = toNum(props.height);
      const page = toNum(props.page);
      return {
        type: 'pdf',
        attrs: {
          src: props.url,
          ...(width !== undefined && { width: Math.round(width) }),
          ...(height !== undefined && { height: Math.round(height) }),
          ...(page !== undefined && { page: Math.round(page) }),
        },
      };
    },
  },
};

/** 파일 주소가 저장 표기에서는 src, 블록에서는 url이다. 캡션과 너비는 적을 표기가 없어 저장하지 않는다 */
const fileRules = (name: string, details: string[] = []): StorageRules => ({
  read: { [name]: ({ attrs: { src, ...attrs } = {} }) => [{ type: name, props: { ...attrs, url: src } }] },
  write: { [name]: ({ props = {} }) => ({ type: name, attrs: { src: props.url, ...Object.fromEntries(details.map((detail) => [detail, props[detail]])) } }) },
});
const rules = [pdfStorageRules, fileRules('video'), fileRules('audio', AUDIO_DETAILS), fileRules('youtube', ['width', 'height', 'start'])];

/** 동영상, 오디오(BlockNote의 블록), PDF, YouTube */
export const media: Contribution = {
  name: 'media',
  blocks: { video: createVideoBlockSpec(), audio: createAudioBlockSpec(), pdf: blockWithoutView(pdfConfig, pdfRules), youtube: blockWithoutView(youtubeConfig, addressRules) },
  extensions: [tiptapExtension(AudioDetails)],
  // 오디오와 YouTube는 Tiptap의 저장 표기를 그대로 쓴다
  storage: [StoredPdf, StoredVideo, Audio, Youtube],
  storageRules: { read: Object.assign({}, ...rules.map(({ read }) => read)), write: Object.assign({}, ...rules.map(({ write }) => write)) },
  menuItems: [
    { id: 'pdf', group: 'media', label: 'block.pdf', icon: 'PDF', keywords: ['pdf'], run: (editor) => insertFileBlock(editor, 'pdf') },
    { id: 'youtube', group: 'media', label: 'block.youtube', icon: '▶', keywords: ['youtube', 'video', '영상'], run: (editor) => insertFileBlock(editor, 'youtube') },
  ],
};
