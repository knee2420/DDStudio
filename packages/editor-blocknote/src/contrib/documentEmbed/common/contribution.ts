import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { documentEmbedConfig, documentEmbedInput, StoredDocumentEmbed, TypedDocumentEmbed } from './DocumentEmbed';

/** 문서 넣기 */
export const documentEmbed: Contribution = {
  name: 'documentEmbed',
  syntax: [
    {
      name: 'documentEmbed', title: '문서 넣기', kind: 'block',
      summary: '다른 문서를 통째로 또는 특정 제목 아래만 미리보기로 끼워 넣습니다.',
      example: ':::documentEmbed {target="문서" heading="제목" label="240"} :::',
      attributes: { target: { required: true }, heading: { note: '그 제목 아래만' }, label: { note: '그림의 크기' } },
      alternates: ['![[문서#제목]]'],
      refers: { to: 'document', by: 'target' },
      capabilities: [
        { menu: 'selection', label: '별도 선택 툴바 없음', status: 'saved', note: '카드 안의 이동 버튼으로 원본 문서를 바로 열 수 있음' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '문서 넣기 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { documentEmbed: blockWithoutView(documentEmbedConfig) },
  extensions: [documentEmbedInput],
  storage: [StoredDocumentEmbed, TypedDocumentEmbed],
};
