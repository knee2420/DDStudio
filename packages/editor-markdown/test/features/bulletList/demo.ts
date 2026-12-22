import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';
import { spec } from './spec';

const demo: Demo = {
  group: 'list',
  order: 1,
  title: '글머리 기호',
  description: '순서가 없는 목록입니다.',
  doc,
  markdown,
  spec,
  css: ['src/browser/bulletList.css', 'src/browser/placeholder.css'],
};

export default demo;
