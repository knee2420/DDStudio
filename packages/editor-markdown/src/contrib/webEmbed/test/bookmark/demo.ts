import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 11,
  title: '북마크',
  description: '웹 페이지를 제목과 설명이 있는 카드로 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
