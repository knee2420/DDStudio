import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 8,
  title: '바꾸기',
  description: '찾은 글자를 다른 글자로 바꿉니다.',
  doc,
  markdown,
};

export default demo;
