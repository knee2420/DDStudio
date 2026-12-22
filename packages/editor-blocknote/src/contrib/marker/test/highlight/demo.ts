import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { at: { quote: '전날 저녁' }, kind: 'highlight' },
];

const demo: Demo = {
  group: 'marker',
  order: 7,
  title: '강조',
  description: '눈여겨볼 곳을 짚습니다.',
  doc,
  markdown,
  onReady: (editor) => MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
