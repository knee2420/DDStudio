import { ConversationListPanel, type ConversationAction } from 'agent-ui/react';
import type { ConversationSummary } from 'agent-ui';
import { useEffect, useRef, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IChatService } from '../common/chatService';

const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 196;
const MAX_WIDTH = 360;
const clampWidth = (width: number) => Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width)));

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
        <div
          className="app-session-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="세션 목록 폭"
          aria-valuenow={width}
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          tabIndex={0}
          onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragged(width);
          }}
          onPointerMove={(event) => {
            if (dragged === null || !boxRef.current) return;
            setDragged(clampWidth(event.clientX - boxRef.current.getBoundingClientRect().left));
          }}
          onPointerUp={() => {
            if (dragged !== null) setWidth(dragged);
            setDragged(null);
          }}
          onKeyDown={({ key }) => {
            if (key === 'ArrowLeft') setWidth((w) => clampWidth(w - 16));
            else if (key === 'ArrowRight') setWidth((w) => clampWidth(w + 16));
          }}
        />
      </aside>
    </>
  );
}
