import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 9,
  title: '문장 속 수식',
  description: '글 사이에 수식을 넣습니다.',
  doc,
  markdown,
};

export default demo;
