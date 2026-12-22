import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 3,
  title: '블록 복제',
  description: '블록을 바로 아래에 하나 더 만듭니다.',
  doc,
  markdown,
};

export default demo;
