import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 7,
  title: '셀 색',
  description: '셀에 배경색을 입힙니다.',
  doc,
  markdown,
};

export default demo;
