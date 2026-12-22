import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { at: { node: 'table' }, kind: 'note', title: '일정표', text: '날짜마다 할 일 하나만 적습니다.' },
  { at: { quote: '해가 뜨기 전' }, kind: 'note', title: '시각', text: '여섯 시쯤입니다.' },
];

const demo: Demo = {
  group: 'marker',
  order: 2,
  title: '설명',
  description: '무엇인지 알려 줍니다. 달 때 따로 고르지 않으면 이 종류입니다.',
  doc,
  markdown,
  onReady: (editor) => MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
