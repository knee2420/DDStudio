// 앱이 편집기를 불러오기 전에도 알아야 하는 이름들

/** 손잡이를 끌 때 싣는, 블록 id의 목록(JSON). 앱이 다른 칸에서 받으면 `readBlockRuns`로 읽는다 */
export const BLOCKS_DRAG_TYPE = 'application/x-dd-blocks';
/** 이 속성을 단 상자는 눌러도 골라 둔 블록을 풀지 않는다. 고른 것을 두고 말을 쓰는 칸이 그렇다 */
export const KEEP_SELECTION = 'data-keep-block-selection';
