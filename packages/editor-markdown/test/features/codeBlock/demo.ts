import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 7,
  title: '코드 블록',
  description: '여러 줄 코드를 언어 표시와 함께 담는 블록입니다.',
  doc,
  markdown,
};

export default demo;
