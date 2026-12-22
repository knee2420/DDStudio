import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 10,
  title: '콜아웃',
  description: '눈에 띄어야 하는 내용을 상자에 담습니다. 안에 다른 블록을 넣을 수 있습니다.',
  doc,
  markdown,
};

export default demo;
