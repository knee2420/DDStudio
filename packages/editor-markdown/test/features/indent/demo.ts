import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'list',
  order: 4,
  title: '들여쓰기',
  description: '목록 항목을 한 단계 안이나 밖으로 옮깁니다.',
  doc,
  markdown,
};

export default demo;
