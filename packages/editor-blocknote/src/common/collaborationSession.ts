import type { Awareness } from 'y-protocols/awareness';
import type { Doc } from 'yjs';

/**
 * 함께 고치기. 사람과 에이전트가 저마다 편집기와 Y.Doc을 하나씩 갖고, 앱이 그 사이의 변경을 주고받는다.
 * 되돌리기는 자기가 고친 것만 되돌린다.
 */
export interface CollaborationSession {
  /** 이 참여자의 문서. 비어 있으면 편집기의 처음 내용으로 채운다. 다른 참여자의 내용은 편집기를 만들기 전에 받아 둔다 */
  document: Doc;
  /** 커서 자리와 이름을 알리는 통로 */
  awareness: Awareness;
  /** 다른 참여자의 화면에서 커서에 붙는 이름과 색 (`#rrggbb`) */
  user: { name: string; color: string };
}
