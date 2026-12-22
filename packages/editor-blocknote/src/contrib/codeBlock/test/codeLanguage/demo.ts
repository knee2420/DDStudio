import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 8,
  title: '코드 블록 언어 선택과 색 구분',
  description: '언어를 고르면 코드의 글자를 색으로 구분합니다.',
  doc,
  markdown,
};

export default demo;
