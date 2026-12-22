import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs';
import type { CollaborationSession } from '../src/index';

/** 참여자 하나. 사람도 에이전트도 문서를 따로 갖는다 */
export function participant(name: string, color: string): CollaborationSession {
  const document = new Doc();
  return { document, awareness: new Awareness(document), user: { name, color } };
}

/** 두 참여자의 변경과 커서를 주고받는다. 실제 앱에서는 프로세스 사이의 통신이 이 일을 한다. 끊을 때 부를 함수를 돌려준다 */
export function linkDocuments(first: CollaborationSession, second: CollaborationSession): () => void {
  const stops = [send(first, second), send(second, first)];
  return () => stops.forEach((stop) => stop());
}

function send(from: CollaborationSession, to: CollaborationSession): () => void {
  const onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin !== to) applyUpdate(to.document, update, from);
  };
  const onCursor = ({ added, updated, removed }: Record<string, number[]>, origin: unknown) => {
    if (origin !== to) applyAwarenessUpdate(to.awareness, encodeAwarenessUpdate(from.awareness, [...added, ...updated, ...removed]), from);
  };
  applyUpdate(to.document, encodeStateAsUpdate(from.document), from);
  from.document.on('update', onUpdate);
  from.awareness.on('update', onCursor);
  return () => {
    from.document.off('update', onUpdate);
    from.awareness.off('update', onCursor);
  };
}
