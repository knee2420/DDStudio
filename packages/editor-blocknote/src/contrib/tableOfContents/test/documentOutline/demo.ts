import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'page',
  order: 1,
  title: '옆 목차',
  description: '문서의 제목을 편집기 옆에 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
