import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'review',
  order: 4,
  title: '단어 수와 글자 수',
  description: '문서나 고른 부분의 단어와 글자를 셉니다.',
  doc,
  markdown,
};

export default demo;
