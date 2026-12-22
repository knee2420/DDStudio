import type { Demo } from '../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'text',
  order: 6,
  title: '링크',
  description: '글자에 주소를 겁니다. 주소를 입력하거나 붙여 넣으면 자동으로 링크가 됩니다.',
  doc,
  markdown,
};

export default demo;
