import type { Demo } from '../../../../../dev/demo';
import type { NewMarker } from '../../../../../src/index';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const MARKERS: NewMarker[] = [
  { id: 'a', at: { quote: '둘째 날에 움직인다' }, kind: 'evidence', title: '근거', text: '일정표에서 가져왔습니다.' },
  { id: 'b', at: { quote: '걸어서 십 분' }, kind: 'change', title: '바뀐 곳' },
  { id: 'c', at: { quote: '하루 십만 원' }, kind: 'warning', title: '경고', text: '항공권은 들어 있지 않습니다.' },
  { id: 'd', at: { node: 'bulletListItem' }, title: '준비물', text: '블록에 달면 블록이 자기 테두리를 그립니다.' },
];

const demo: Demo = {
  group: 'marker',
  order: 1,
  title: 'Marker 달기',
  description: '글자나 블록에 번호와 설명을 답니다. 사람, 팀원, 에이전트가 함께 달고 고치고 뗍니다.',
  doc,
  markdown,
  onReady: (editor) =>
    MARKERS.forEach((marker) => editor.commands.addMarker(marker)),
};

export default demo;
