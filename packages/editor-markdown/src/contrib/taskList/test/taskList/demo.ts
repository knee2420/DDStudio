import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'list',
  order: 3,
  title: '할 일',
  description: '체크할 수 있는 목록입니다.',
  doc,
  markdown,
};

export default demo;
