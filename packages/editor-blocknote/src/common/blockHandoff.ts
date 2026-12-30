// 앱이 편집기를 불러오기 전에도 알아야 하는 이름들

/** 손잡이를 끌 때 싣는, 블록 id의 목록(JSON). 앱이 다른 칸에서 받으면 `readBlockRuns`로 읽는다 */
export const BLOCKS_DRAG_TYPE = 'application/x-dd-blocks';
/** 이 속성을 단 상자는 눌러도 골라 둔 블록을 풀지 않는다. 고른 것을 두고 말을 쓰는 칸이 그렇다 */
export const KEEP_SELECTION = 'data-keep-block-selection';
/** 블록 안에서 사람이 직접 조작하는 자리(PDF 보기, 넣은 문서). 여기서 누르고, 끌고, 치고, 복사하는 일은 편집기가 받지 않는다 */
const OWN_INPUT_NAME = 'data-own-input';
/** 그 자리의 상자에 펼쳐 넣는다. 누르면 초점도 이 상자가 받아야 키와 복사가 편집기로 가지 않는다 */
export const OWN_INPUT = { [OWN_INPUT_NAME]: '', tabIndex: -1 };
/** 이 편집기의 블록이 내준 자리에서 일어난 일이면 그 상자. 그 자리에 놓인 다른 편집기에게는 자기 일이라 null이다 */
export function findOwnInput(target: EventTarget | null, editor: HTMLElement): HTMLElement | null {
  const place = target instanceof Node ? (target instanceof Element ? target : target.parentElement)?.closest<HTMLElement>(`[${OWN_INPUT_NAME}]`) : null;
  return place && place !== editor && editor.contains(place) ? place : null;
}
