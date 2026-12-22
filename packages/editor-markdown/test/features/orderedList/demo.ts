import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'list',
  order: 2,
  title: '번호 매기기',
  description: '순서가 있는 목록입니다.',
  doc,
  markdown,
};

export default demo;
