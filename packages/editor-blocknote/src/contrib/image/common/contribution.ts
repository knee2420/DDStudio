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
  syntax: [
    {
      name: 'image',
      title: '이미지',
      kind: 'block',
      summary: '파일 주소, 이름|너비, 캡션("제목")은 저장됩니다. 정렬과 배경색은 UI가 켜져 있지만 저장 시 초기화됩니다.',
      example: '![이름|240](그림.png "캡션")',
      capabilities: [
        { menu: 'selection', label: '파일 바꾸기 · 삭제 · 다운로드', prop: 'url', markdown: '(그림.png)', status: 'saved', note: '이미지 경로 변경 반영' },
        { menu: 'selection', label: '이름 바꾸기 · 가로 너비 리사이즈', prop: 'name · previewWidth', markdown: '![이름|240]', status: 'saved', note: 'alt 영역에 이름|너비로 왕복 저장' },
        { menu: 'selection', label: '캡션 수정', prop: 'caption', markdown: '"캡션"', status: 'saved', note: 'Markdown title 영역에 저장' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '툴바에 버튼이 켜져 있지만 저장 시 왼쪽 정렬로 초기화' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '이미지 블록 단위 조작 반영' },
        { menu: 'block', label: '배경색', prop: 'backgroundColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 저장 안 됨' },
      ],
      unsaved: ['textAlignment', 'backgroundColor'],
    },
    { name: 'inlineImage', title: '문장 안 이미지', kind: 'inline', summary: '문단 중간에 끼워 넣는 이미지입니다.', example: '앞의 글 ![설명](그림.png "제목") 뒤의 글' },
  ],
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
