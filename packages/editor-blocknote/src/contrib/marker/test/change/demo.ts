import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { at: { quote: '아홉 시' }, kind: 'change', title: '여덟 시에서 바꿈', text: '첫 기차가 늦춰졌습니다.' },
  { at: { node: 'bulletListItem', quote: '우산' }, kind: 'change', title: '새로 넣음', text: '비 예보가 있습니다.' },
];

const demo: Demo = {
  group: 'marker',
  order: 5,
  title: '바뀐 곳',
  description: '고친 곳을 알립니다.',
  doc,
  markdown,
  onReady: (editor) => MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
