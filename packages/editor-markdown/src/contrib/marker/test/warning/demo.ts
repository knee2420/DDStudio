import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { at: { quote: '사십만 원' }, kind: 'warning', title: '계산이 맞지 않음', text: '하루 십만 원이면 사흘에 삼십만 원입니다.' },
];

const demo: Demo = {
  group: 'marker',
  order: 6,
  title: '경고',
  description: '틀렸거나 위험한 곳을 짚습니다.',
  doc,
  markdown,
  onReady: (editor) => MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
