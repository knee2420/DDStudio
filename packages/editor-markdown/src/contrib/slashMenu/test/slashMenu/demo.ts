import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'menu',
  order: 1,
  title: '/ 메뉴',
  description: '`/`를 치면 넣을 수 있는 블록이 뜹니다.',
  doc,
  markdown,
};

export default demo;
