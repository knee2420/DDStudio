import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 6,
  title: '구분선',
  description: '내용을 가로줄로 나눕니다.',
  doc,
  markdown,
};

export default demo;
