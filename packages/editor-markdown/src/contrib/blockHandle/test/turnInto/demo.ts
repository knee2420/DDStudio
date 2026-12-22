import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 4,
  title: '블록 전환',
  description: '블록의 종류를 바꿉니다.',
  doc,
  markdown,
};

export default demo;
