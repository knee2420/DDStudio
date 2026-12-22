import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'menu',
  order: 3,
  title: '+ 버튼',
  description: '블록 왼쪽에 떠서 아래에 새 블록을 넣습니다.',
  doc,
  markdown,
};

export default demo;
