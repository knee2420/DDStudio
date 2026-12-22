import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 1,
  title: '블록 선택',
  description: '글자가 아니라 블록을 통째로 고릅니다.',
  doc,
  markdown,
};

export default demo;
