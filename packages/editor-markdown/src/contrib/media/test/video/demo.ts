import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 9,
  title: '동영상',
  description: '파일이나 YouTube, Vimeo 영상을 넣습니다.',
  doc,
  markdown,
};

export default demo;
