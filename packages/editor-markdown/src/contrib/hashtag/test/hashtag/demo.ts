import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 10,
  title: '태그',
  description: '글에 분류를 답니다.',
  doc,
  markdown,
};

export default demo;
