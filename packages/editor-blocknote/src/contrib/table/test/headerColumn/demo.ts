import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 4,
  title: '헤더 열',
  description: '표의 첫 열을 이름 칸으로 씁니다.',
  doc,
  markdown,
};

export default demo;
