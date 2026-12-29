import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'page',
  order: 3,
  title: '고른 글 감싸기',
  description: '글을 고르고 괄호나 따옴표를 치면 감쌉니다.',
  doc,
  markdown,
};

export default demo;
