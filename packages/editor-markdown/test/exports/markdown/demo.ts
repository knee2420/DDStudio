import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'start',
  order: 2,
  title: 'Markdown',
  description: 'Markdown 파일을 읽고 쓰는 방법과 왕복 규칙입니다.',
  doc,
  extensions: [],
  markdown,
};

export default demo;
