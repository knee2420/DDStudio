import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 1,
  title: '간단한 표',
  description: '행과 열로 내용을 정리합니다.',
  doc,
  markdown,
};

export default demo;
