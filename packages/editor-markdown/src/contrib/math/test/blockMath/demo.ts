import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 12,
  title: '수식 블록',
  description: '한 줄을 차지하는 수식을 넣습니다.',
  doc,
  markdown,
};

export default demo;
