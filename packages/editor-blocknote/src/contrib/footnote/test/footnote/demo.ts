import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 19,
  title: '각주',
  description: '본문에 번호를 달고, 내용은 따로 적습니다.',
  doc,
  markdown,
};

export default demo;
