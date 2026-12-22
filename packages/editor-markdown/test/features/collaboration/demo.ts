import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'review',
  order: 6,
  title: '함께 편집',
  description: '사람과 에이전트가 같은 문서를 동시에 고칩니다. 서로의 커서가 이름과 함께 보입니다.',
  doc,
  markdown,
};

export default demo;
