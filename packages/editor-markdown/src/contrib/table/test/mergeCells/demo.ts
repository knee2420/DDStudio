import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 5,
  title: '셀 병합',
  description: '여러 셀을 하나로 합칩니다.',
  doc,
  markdown,
};

export default demo;
