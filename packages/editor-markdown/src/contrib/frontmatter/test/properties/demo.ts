import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 17,
  title: '속성',
  description: '문서 맨 위의 frontmatter(YAML)를 표처럼 보고 고칩니다.',
  doc,
  markdown,
};

export default demo;
