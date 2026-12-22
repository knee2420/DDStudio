import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 9,
  title: '코드 블록 버튼',
  description: '코드를 복사하거나, 긴 줄을 화면에서만 바꿔 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
