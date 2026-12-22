import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 4,
  title: '취소선',
  description: '글자 가운데에 줄을 긋습니다.',
  doc,
  markdown,
};

export default demo;
