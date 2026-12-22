import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 3,
  title: '밑줄',
  description: '글자에 밑줄을 긋습니다.',
  doc,
  markdown,
};

export default demo;
