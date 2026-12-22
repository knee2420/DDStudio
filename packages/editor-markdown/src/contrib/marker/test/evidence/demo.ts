import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { at: { quote: '2만 원' }, kind: 'evidence', title: '요금표 3쪽', text: '2026년 요금입니다.' },
  { at: { node: 'blockquote' }, kind: 'evidence', title: '공식 안내문', text: '안내문에서 옮겨 적었습니다.' },
];

const demo: Demo = {
  group: 'marker',
  order: 3,
  title: '근거',
  description: '글이 무엇을 보고 쓰였는지 보여 줍니다.',
  doc,
  markdown,
  onReady: (editor) => MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
