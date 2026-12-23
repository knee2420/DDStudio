import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'block',
  order: 20,
  title: '도표',
  description: '글로 적은 순서도와 차트를 그림으로 보여 줍니다.',
  doc,
  markdown,
};

export default demo;
