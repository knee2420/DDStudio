import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';
import { spec } from './spec';

const demo: Demo = {
  group: 'block',
  order: 2,
  title: '제목 1~3',
  description: '글의 큰 단락을 나누는 제목입니다.',
  doc,
  markdown,
  spec,
  css: ['src/browser/heading.css', 'src/browser/placeholder.css'],
};

export default demo;
