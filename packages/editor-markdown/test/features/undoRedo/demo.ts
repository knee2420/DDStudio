import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 6,
  title: '되돌리기와 다시 실행',
  description: '고친 것을 되돌리거나 다시 실행합니다.',
  doc,
  markdown,
};

export default demo;
