import { useEffect, useMemo } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { CHAT_VIEW } from '../common/chat';
import { IComposerContext } from '../common/chatService';

/** 입력칸에 붙은 자리를 문서 위에도 칠한다. 말을 쓰러 가면 화면의 선택은 풀리므로, 무엇을 붙였는지 여기서 보인다 */
export function AttachedPlaces({ view }: DocumentLayerProps) {
  const context = useService(IComposerContext);
  const { rightOpen, rightView } = useObservable(useService(ILayoutService).panels);
  // 입력칸이 보이지 않으면 왜 칠했는지 알 수 없다
  const isShown = rightOpen && rightView === CHAT_VIEW;
  const items = useObservable(context.items);
  const picked = useObservable(context.picked);
  const anchors = useMemo(
    // 골라 둔 블록은 편집기가 이미 칠해 두었다
    () => !isShown ? [] : [...items, ...picked.filter(({ blocks }) => blocks === null)].flatMap(({ target }) => (target.uri === view.uri && target.anchor ? [target.anchor] : [])),
    [isShown, items, picked, view],
  );
  const places = useAnchorPlaces(view, anchors);
  useEffect(() => {
    const highlight = setHighlight('app-attached', view, places.flatMap((place) => (place ? [place.range] : [])));
    return () => highlight.dispose();
  }, [view, places]);
  return null;
}
