import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 2,
  title: '행과 열 추가',
  description: '표에 행과 열을 넣고 뺍니다.',
  doc,
  markdown,
};

export default demo;
