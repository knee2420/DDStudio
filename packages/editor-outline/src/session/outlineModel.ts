import type { OutlineDocument } from '../core';
import type { OutlineDocumentPort } from './editorStore';

/** 열려 있는 문서 하나. 저장할 내용의 주인이다. 여러 화면이 함께 쓸 수 있다. */
export interface OutlineModel extends OutlineDocumentPort {
  getDocument: () => OutlineDocument;
  /** 바뀔 때마다 알린다. 앱은 여기서 저장을 예약한다. */
  subscribe: (listener: () => void) => () => void;
  setTitle: (title: string) => void;
  /** 밖에서 파일이 바뀌었을 때 통째로 바꾼다. 실행 취소 기록은 비워진다. */
  replace: (document: OutlineDocument) => void;
}

export function createOutlineModel(initial: OutlineDocument): OutlineModel {
  let document = initial;
  const listeners = new Set<() => void>();
  const set = (next: OutlineDocument) => {
    if (next === document) return;
    document = next;
    for (const listener of [...listeners]) listener();
  };
  const change = (fields: Partial<OutlineDocument>) => set({ ...document, ...fields, updatedAt: Date.now() });

  return {
    getDocument: () => document,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getRoots: () => document.rootNodes,
    commitRoots: (rootNodes) => change({ rootNodes }),
    setDefaultView: (defaultView) => change({ defaultView }),
    setTitle: (title) => {
      if (title !== document.title) change({ title });
    },
    replace: set,
  };
}
