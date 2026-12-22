import { expect, onTestFinished, test } from 'vitest';
import { contribExtensions, createEditor, findRanges, type DocumentTarget } from '../../src/index';

const MARKDOWN = '# 여행\n\n## 준비물\n\n여권과 **충전기** 챙기기\n\n### 옷\n\n코트\n\n## 일정\n\n여권 확인\n';

function find(target: DocumentTarget, markdown = MARKDOWN) {
  const editor = createEditor({ markdown, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  return findRanges(editor, target).map(({ from, to }) => editor.state.doc.textBetween(from, to, '/'));
}

test('제목은 같은 단계의 다음 제목 앞까지다', () => {
  expect(find({ heading: '준비물' })).toEqual(['준비물/여권과 충전기 챙기기/옷/코트']);
  expect(find({ heading: '### 옷' })).toEqual(['옷/코트']);
  expect(find({ heading: '없는 제목' })).toEqual([]);
});

test('인용문은 나온 곳을 모두 찾고, 제목으로 좁힌다', () => {
  expect(find({ quote: '여권' })).toHaveLength(2);
  expect(find({ heading: '일정', quote: '여권' })).toEqual(['여권']);
});

test('Markdown에서 옮겨 적은 인용문도 찾는다', () => {
  expect(find({ quote: '여권과 **충전기**' })).toEqual(['여권과 충전기']);
  expect(find({ quote: '- 둘' }, '- 하나\n- 둘\n')).toEqual(['둘']);
});

test('글자가 아닌 것이 앞에 있어도 자리가 맞다', () => {
  expect(find({ quote: '에게' }, '[@ id="hong" label="홍길동"]에게 묻기\n')).toEqual(['에게']);
});

test('노드 이름으로 블록을 찾는다. 겹쳐 있으면 바깥 것이고, quote를 적으면 그 글자가 든 것만이다', () => {
  const list = '- 하나\n  - 안쪽\n\n글\n\n- 둘\n';
  expect(find({ node: 'bulletListItem' }, list)).toEqual(['하나/안쪽', '둘']);
  expect(find({ node: 'bulletListItem', quote: '둘' }, list)).toEqual(['둘']);
  expect(find({ heading: '일정', node: 'paragraph' })).toEqual(['여권 확인']);
});
