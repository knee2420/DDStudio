import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 5,
  title: '인라인 코드',
  description: '문장 안의 글자를 코드로 표시합니다.',
  doc,
  markdown,
};

export default demo;
