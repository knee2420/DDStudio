import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 2,
  title: '블록 이동',
  description: '블록을 위아래로 옮깁니다.',
  doc,
  markdown,
};

export default demo;
