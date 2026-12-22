import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'start',
  order: 1,
  title: '코어',
  description: '바탕 확장만 켠 편집기입니다. Markdown 파일을 읽고, 고친 뒤 다시 Markdown으로 씁니다.',
  doc,
  extensions: [],
  markdown,
};

export default demo;
