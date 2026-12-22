import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'menu',
  order: 4,
  title: '⋮⋮ 손잡이',
  description: '블록을 끌어 옮기고, 눌러서 블록 메뉴를 엽니다.',
  doc,
  markdown,
};

export default demo;
