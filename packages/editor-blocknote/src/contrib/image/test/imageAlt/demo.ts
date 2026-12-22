import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 2,
  title: '이미지 대체 텍스트',
  description: '이미지를 볼 수 없을 때 대신 읽을 글입니다.',
  doc,
  markdown,
};

export default demo;
