import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 5,
  title: '블록 안 줄 바꿈',
  description: '같은 문단 안에서 줄을 바꿉니다.',
  doc,
  markdown,
};

export default demo;
