import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 1,
  title: '페이지 링크',
  description: '다른 문서로 가는 링크입니다.',
  doc,
  markdown,
};

export default demo;
