import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'review',
  order: 2,
  title: '편집 제안',
  description: '고친 내용을 바로 적용하지 않고 제안으로 남깁니다.',
  doc,
  markdown,
};

export default demo;
