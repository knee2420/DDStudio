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
  syntax: [
    {
      name: 'pdf', title: 'PDF', kind: 'block',
      summary: '문서 안에 PDF 뷰어를 끼워 넣습니다. 이름·캡션 버튼은 툴바에서 이미 숨겨 두었습니다.',
      example: ':::pdf {src="보고서.pdf" width="480" height="320" page="2"} :::',
      attributes: { src: { required: true }, width: {}, height: {}, page: { note: '처음 여는 쪽' } },
      refers: { to: 'address', by: 'src' },
      capabilities: [
        { menu: 'selection', label: '파일 바꾸기 · 삭제 · 다운로드', prop: 'url', markdown: 'src="보고서.pdf"', status: 'saved', note: 'PDF 파일 경로 변경 반영' },
        { menu: 'selection', label: '가로·세로 크기 리사이즈', prop: 'previewWidth · height', markdown: 'width="480" height="320"', status: 'saved', note: '핸들 드래그로 조절한 폭·높이 저장' },
        { menu: 'selection', label: '캡션 · 이름 바꾸기', prop: 'name · caption', status: 'hidden-prop', note: '툴바에서 이미 숨겨 둔 엔진 내부 속성' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: 'PDF 블록 단위 조작 반영' },
      ],
      hiddenProps: ['name', 'caption'],
    },
    {
      name: 'youtube', title: '유튜브', kind: 'block',
      summary: '유튜브 영상을 주소와 크기·시작 시간과 함께 저장합니다.',
      example: ':::youtube {src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" width="480" height="270" start="30"} :::',
      attributes: { src: { required: true }, width: {}, height: {}, start: { note: '시작할 초' } },
      refers: { to: 'address', by: 'src' },
      capabilities: [
        { menu: 'selection', label: '삭제', status: 'saved', note: '주소 기반 블록이라 올리기·내려받기 버튼은 숨김' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '유튜브 블록 단위 조작 반영' },
      ],
    },
    {
      name: 'video', title: '영상', kind: 'block',
      summary: '영상 파일 주소만 저장합니다. 너비·정렬·캡션·배경색은 저장되지 않습니다.',
      example: ':::video {src="영상.mp4"} :::',
      attributes: { src: { required: true } },
      refers: { to: 'address', by: 'src' },
      capabilities: [
        { menu: 'selection', label: '파일 바꾸기 · 삭제 · 다운로드', prop: 'url', markdown: 'src="영상.mp4"', status: 'saved', note: '영상 파일 경로 변경 반영' },
        { menu: 'selection', label: '캡션 · 이름 바꾸기', prop: 'name · caption', status: 'unsaved-ui', note: '툴바에 켜져 있지만 저장 안 됨' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '조작 가능하지만 저장 시 초기화' },
        { menu: 'selection', label: '가로 크기 리사이즈', prop: 'previewWidth', status: 'unsaved-ui', note: 'PDF·유튜브는 같은 조작을 width로 저장하는데 영상만 저장 안 됨' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '영상 블록 단위 조작 반영' },
        { menu: 'block', label: '배경색', prop: 'backgroundColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 저장 안 됨' },
      ],
      unsaved: ['name', 'caption', 'previewWidth', 'textAlignment', 'backgroundColor'],
    },
    {
      name: 'audio', title: '소리', kind: 'block',
      summary: '오디오 파일 주소와 재생 옵션을 저장합니다. 이름·캡션·배경색은 저장되지 않습니다.',
      example: ':::audio {src="소리.mp3" controls preload="metadata"} :::',
      attributes: { src: { required: true }, controls: { note: '값 없이 적는다' }, preload: { values: ['none', 'metadata', 'auto'] } },
      refers: { to: 'address', by: 'src' },
      capabilities: [
        { menu: 'selection', label: '파일 바꾸기 · 삭제 · 다운로드', prop: 'url', markdown: 'src="소리.mp3"', status: 'saved', note: '오디오 파일 경로 변경 반영' },
        { menu: 'selection', label: '캡션 · 이름 바꾸기', prop: 'name · caption', status: 'unsaved-ui', note: '툴바에 켜져 있지만 저장 안 됨' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '오디오 블록 단위 조작 반영' },
        { menu: 'block', label: '배경색', prop: 'backgroundColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 저장 안 됨' },
      ],
      unsaved: ['name', 'caption', 'backgroundColor'],
    },
  ],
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
