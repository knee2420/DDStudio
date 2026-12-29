import type { BlockConfig } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** PDF. BlockNote의 파일 블록 속성에 쪽 번호와 높이를 더한다 */
export const pdfConfig = {
  type: 'pdf',
  propSchema: {
    url: { default: '' },
    name: { default: '' },
    caption: { default: '' },
    previewWidth: { default: undefined, type: 'number' },
    page: { default: undefined, type: 'number' },
    height: { default: undefined, type: 'number' },
  },
  content: 'none',
} as const satisfies BlockConfig;
export const pdfRules = { meta: { fileBlockAccept: ['.pdf', 'application/pdf'] } };

/** YouTube. 주소로만 채운다 */
export const youtubeConfig = {
  type: 'youtube',
  propSchema: { url: { default: '' }, width: { default: 640 }, height: { default: 480 }, start: { default: 0 } },
  content: 'none',
} as const satisfies BlockConfig;

const kept = { default: null, rendered: false };
/** 저장 표기에 적힌 오디오 속성. BlockNote의 오디오 블록은 모르지만 파일에서 사라지지 않게 들고 있는다 */
export const AUDIO_DETAILS = ['controls', 'autoplay', 'loop', 'muted', 'preload', 'controlslist', 'crossorigin', 'disableremoteplayback'];
export const AudioDetails = Extension.create({
  name: 'audioDetails',
  addGlobalAttributes: () => [{ types: ['audio'], attributes: Object.fromEntries(AUDIO_DETAILS.map((name) => [name, kept])) }],
});

/** `:::pdf {src="파일.pdf" page="2" height="320"} :::`. page는 처음 여는 쪽이고, 읽으며 넘긴 쪽은 적지 않는다 */
export const StoredPdf = Node.create({ name: 'pdf', ...atomBlock('pdf', ['src', 'width', 'height', 'page']) });
/** `:::video {src="파일.mp4"} :::` */
export const StoredVideo = Node.create({ name: 'video', ...atomBlock('video', ['src']) });
