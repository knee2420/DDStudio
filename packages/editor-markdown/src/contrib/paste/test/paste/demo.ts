import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'selection',
  order: 9,
  title: '웹에서 붙여 넣기',
  description: '웹 페이지의 서식을 Markdown으로 바꿔 넣습니다.',
  doc,
  markdown,
};

export default demo;
