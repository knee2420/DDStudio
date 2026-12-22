import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 2,
  title: '기울임',
  description: '글자를 기울입니다.',
  doc,
  markdown,
};

export default demo;
