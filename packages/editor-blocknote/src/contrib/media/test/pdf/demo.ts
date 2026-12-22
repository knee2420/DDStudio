import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 8,
  title: 'PDF',
  description: 'PDF를 문서 안에서 봅니다.',
  doc,
  markdown,
};

export default demo;
