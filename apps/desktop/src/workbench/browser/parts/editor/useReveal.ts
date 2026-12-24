import { useEffect } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorService } from '../../../services/editor/common/editorService';

/** 탭에 온 「이 자리로」를 따른다. 아직 그려지지 않았으면 그려질 때까지 기다린다 */
export function useReveal(tabId: string, view: IDocumentView | null): void {
  const reveal = useObservable(useService(IEditorService).revealOf(tabId));
  useEffect(() => {
    if (!view || !reveal || view.reveal(reveal.anchor)) return;
    const subscription = view.onDidLayout(() => view.reveal(reveal.anchor) && subscription.dispose());
    const giveUp = setTimeout(() => subscription.dispose(), 5000);
    return () => {
      clearTimeout(giveUp);
      subscription.dispose();
    };
  }, [view, reveal]);
}
