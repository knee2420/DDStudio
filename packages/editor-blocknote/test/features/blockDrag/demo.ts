import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'menu',
  order: 5,
  title: '끌어 놓기',
  description: '블록과 파일을 끌어, 선이 보이는 자리에 놓습니다.',
  doc,
  markdown,
};

export default demo;
