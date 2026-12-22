import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 1,
  title: '굵게',
  description: '글자를 굵게 합니다.',
  doc,
  markdown,
};

export default demo;
