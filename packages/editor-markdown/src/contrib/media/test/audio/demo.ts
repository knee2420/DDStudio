import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 10,
  title: '오디오',
  description: '소리 파일을 문서 안에서 듣습니다.',
  doc,
  markdown,
};

export default demo;
