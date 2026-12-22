import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 5,
  title: '인용',
  description: '다른 글에서 가져온 말을 구분해 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
