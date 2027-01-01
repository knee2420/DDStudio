import { ConversationListPanel, type ConversationAction } from 'agent-ui/react';
import type { ConversationSummary } from 'agent-ui';
import { ResizeHandle } from 'design-kit/core/layout/resize-handle';
import { useEffect, useRef, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IChatService } from '../common/chatService';

const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 196;
const MAX_WIDTH = 360;

export interface SessionSideProps {
  open: boolean;
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  onClose: () => void;
  extraActions: (item: ConversationSummary) => readonly ConversationAction[];
}

/**
 * AI 채팅 뷰 왼쪽에 붙는 비모달 실행 대시보드 레일 (`DocumentSide`와 대칭 구조).
 * 채팅 영역이 넓으면(>= 620px) 나란히 고정 + 폭 리사이즈, 좁으면(.app-chat 내부 한정) 슬라이드 오버레이로 동작한다.
 */
export function SessionSide({ open, searchOpen, onSearchOpenChange, onClose, extraActions }: SessionSideProps) {
  const chat = useService(IChatService);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [dragged, setDragged] = useState<number | null>(null);
  const [matchedIds, setMatchedIds] = useState<ReadonlySet<string> | null>(null);
  const boxRef = useRef<HTMLElement>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        const containerWidth = boxRef.current?.parentElement?.getBoundingClientRect().width ?? 0;
        if (containerWidth < 620) onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSearchQueryChange = (query: string) => {
    const seq = (searchSeq.current += 1);
    const trimmed = query.trim();
    if (!trimmed) {
      setMatchedIds(null);
      return;
    }
    void chat
      .search(trimmed)
      .then((ids) => {
        if (searchSeq.current === seq) setMatchedIds(new Set(ids));
      })
      .catch(() => {
        if (searchSeq.current === seq) setMatchedIds(null);
      });
  };

  if (!open) return null;

  const shownWidth = dragged ?? width;

  return (
    <>
      <div className="app-session-scrim" aria-hidden="true" onClick={onClose} />
      <aside ref={boxRef} className="app-session-side" aria-label="세션 대시보드" style={{ width: shownWidth }}>
        <ConversationListPanel
          searchOpen={searchOpen}
          onSearchOpenChange={onSearchOpenChange}
          matchedIds={matchedIds}
          onSearchQueryChange={handleSearchQueryChange}
          extraActions={extraActions}
          onSelect={() => {
            const containerWidth = boxRef.current?.parentElement?.getBoundingClientRect().width ?? 0;
            if (containerWidth < 620) onClose();
          }}
        />
        <ResizeHandle label="세션 목록 폭" value={shownWidth} min={MIN_WIDTH} max={MAX_WIDTH} initialValue={DEFAULT_WIDTH} onChange={setDragged} onCommit={(next) => { setWidth(next); setDragged(null); }} />
      </aside>
    </>
  );
}
