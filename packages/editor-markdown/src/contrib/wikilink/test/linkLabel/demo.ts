import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 8,
  title: '링크에 보일 글자',
  description: '문서 이름 대신 다른 글자를 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
