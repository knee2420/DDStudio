import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'media',
  order: 12,
  title: '임베드',
  description: '웹 페이지를 문서 안에 띄웁니다.',
  doc,
  markdown,
};

export default demo;
