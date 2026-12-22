import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 14,
  title: '탭',
  description: '같은 자리에 여러 내용을 겹쳐 두고 골라 봅니다.',
  doc,
  markdown,
};

export default demo;
