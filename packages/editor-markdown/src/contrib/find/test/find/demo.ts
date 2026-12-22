import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 7,
  title: '페이지 안 검색',
  description: '문서 안에서 글자를 찾습니다.',
  doc,
  markdown,
};

export default demo;
