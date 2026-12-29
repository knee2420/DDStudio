import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'page',
  order: 2,
  title: '접기',
  description: '제목과 목록의 아래를 접어 둡니다.',
  doc,
  markdown,
};

export default demo;
