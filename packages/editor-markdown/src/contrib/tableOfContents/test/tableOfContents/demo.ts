import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 15,
  title: '목차 블록',
  description: '문서의 제목을 모아 본문 안에 보여 줍니다. 누르면 그 제목으로 갑니다.',
  doc,
  markdown,
};

export default demo;
