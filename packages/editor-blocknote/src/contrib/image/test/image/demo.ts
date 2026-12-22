import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 1,
  title: '이미지',
  description: '이미지를 넣습니다.',
  doc,
  markdown,
};

export default demo;
