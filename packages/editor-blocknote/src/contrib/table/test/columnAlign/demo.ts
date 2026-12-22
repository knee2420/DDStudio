import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'table',
  order: 9,
  title: '열 맞춤',
  description: '열의 글자를 왼쪽, 가운데, 오른쪽에 맞춥니다.',
  doc,
  markdown,
};

export default demo;
