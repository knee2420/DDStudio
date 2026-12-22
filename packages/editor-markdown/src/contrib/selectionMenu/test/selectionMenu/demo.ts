import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'menu',
  order: 2,
  title: '선택 메뉴',
  description: '글자를 고르면 서식 버튼이 뜹니다.',
  doc,
  markdown,
};

export default demo;
