import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 1,
  title: '텍스트',
  description: '기본 문단입니다.',
  doc,
  markdown,
};

export default demo;
