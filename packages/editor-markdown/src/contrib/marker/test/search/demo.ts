import type { Demo } from '../../../../../dev/demo';
import { findRanges } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'marker',
  order: 4,
  title: '검색 결과',
  description: '찾은 곳을 모두에게 보여 줍니다.',
  doc,
  markdown,
  onReady: (editor) => findRanges(editor, { quote: '숙소' }).forEach((at) => editor.commands.addMarker({ at, kind: 'search', title: '숙소' })),
};

export default demo;
