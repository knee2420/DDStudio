import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 13,
  title: '열 나누기',
  description: '블록을 옆으로 나란히 놓습니다.',
  doc,
  markdown,
};

export default demo;
