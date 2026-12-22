import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 9,
  title: '문서 넣기',
  description: '다른 문서의 전체나 제목 아래를 읽기 전용으로 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
