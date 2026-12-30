import { insertFileBlock } from '../../../common/blockActions';
import { addressRules, blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { bookmarkConfig, embedConfig, StoredBookmark, StoredEmbed } from './WebEmbed';

/** 북마크, 임베드 */
export const webEmbed: Contribution = {
  name: 'webEmbed',
  syntax: [
    {
      name: 'bookmark',
      title: '북마크',
      kind: 'block',
      summary: '웹 주소를 제목·설명 카드로 표시합니다.',
      example: ':::bookmark {url="https://example.com" title="제목" description="설명"} :::',
      attributes: { url: { required: true }, title: { words: true }, description: { words: true } },
      inline: { shows: ['title', 'description', 'url'] },
      refers: { to: 'address', by: 'url' },
      capabilities: [
        { menu: 'selection', label: '삭제', status: 'saved', note: '주소 기반 블록이라 올리기·내려받기 버튼은 숨김' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '북마크 블록 단위 조작 반영' },
      ],
    },
    {
      name: 'embed',
      title: '웹 페이지',
      kind: 'block',
      summary: '외부 웹 페이지를 프레임으로 끼워 넣습니다.',
      example: ':::embed {url="https://example.com"} :::',
      attributes: { url: { required: true } },
      refers: { to: 'address', by: 'url' },
      capabilities: [
        { menu: 'selection', label: '삭제', status: 'saved', note: '주소 기반 블록이라 올리기·내려받기 버튼은 숨김' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '웹 페이지 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { bookmark: blockWithoutView(bookmarkConfig, addressRules), embed: blockWithoutView(embedConfig, addressRules) },
  storage: [StoredBookmark, StoredEmbed],
  menuItems: [
    { id: 'bookmark', group: 'media', label: 'block.bookmark', icon: '🔖', keywords: ['bookmark', 'link'], run: (editor) => insertFileBlock(editor, 'bookmark') },
    { id: 'embed', group: 'media', label: 'block.embed', icon: '⧉', keywords: ['embed', 'iframe'], run: (editor) => insertFileBlock(editor, 'embed') },
  ],
};
