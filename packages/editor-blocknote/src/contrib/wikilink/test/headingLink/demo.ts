import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 7,
  title: '제목 링크',
  description: '문서 안의 제목 하나로 가는 링크입니다.',
  doc,
  markdown,
};

export default demo;
