import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 3,
  title: '제목 4',
  description: '제목 3 아래 단계의 제목입니다.',
  doc,
  markdown,
};

export default demo;
