import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 5,
  title: '사용자 멘션',
  description: '사람이나 에이전트를 가리킵니다.',
  doc,
  markdown,
};

export default demo;
