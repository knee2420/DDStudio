import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'reference',
  order: 6,
  title: '날짜와 리마인더',
  description: '날짜를 넣습니다. 시각이 있으면 리마인더입니다.',
  doc,
  markdown,
};

export default demo;
