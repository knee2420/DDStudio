import { ArrowLeft, CheckCircle2, LocateFixed, MessageSquare, X } from 'lucide-react';
import type { ComposerSessionItem, ComposerSessionStatus } from '../headless/composerTypes';
import './agentUi.css';

export const SESSION_STATUS_LABEL: Readonly<Record<ComposerSessionStatus, string>> = {
  idle: '대기',
  running: '실행 중',
  queued: '대기열',
  awaiting_approval: '승인 대기',
  needs_review: '검토 필요',
  done: '끝남',
  error: '오류',
  interrupted: '중단됨',
};

export function SessionStatusDot({ status }: { readonly status: ComposerSessionStatus }) {
  return <span className="agent-session-dot" data-status={status} title={SESSION_STATUS_LABEL[status]} aria-label={SESSION_STATUS_LABEL[status]} />;
}

export interface SessionTabsProps {
  readonly mainKey: string;
  readonly openTabKeys: readonly string[];
  readonly foregroundKey: string;
  readonly canGoBack: boolean;
  readonly sessions: readonly ComposerSessionItem[];
  readonly onSelect: (key: string) => void;
  readonly onBack: () => void;
  readonly onCloseTab: (key: string) => void;
  readonly onRevealAnchor?: (key: string) => void;
  readonly onComplete?: (key: string) => void;
}

/**
 * 멀티 세션 탭바 + 기준점(Anchor) 띠 (`ai-composer/ComposerTabs.tsx` 대응).
 */
export function SessionTabs({
  mainKey,
  openTabKeys,
  foregroundKey,
  canGoBack,
  sessions,
  onSelect,
  onBack,
  onCloseTab,
  onRevealAnchor,
  onComplete,
}: SessionTabsProps) {
  const byKey = new Map(sessions.map((s) => [s.key, s]));
  const fg = byKey.get(foregroundKey) ?? null;
  if (openTabKeys.length <= 1) return null;

  return (
    <div className="agent-session-tabs-wrap">
      <div className="agent-session-tabs" data-testid="composer-tabs">
        <button
          type="button"
          className="agent-session-tab-back"
          data-testid="composer-tab-back"
          disabled={!canGoBack}
          onClick={onBack}
          title="직전 탭 (Alt+[)"
          aria-label="직전 탭"
        >
          <ArrowLeft size={13} />
        </button>

        <div className="agent-session-tab-list">
          {openTabKeys.map((key) => {
            const view = byKey.get(key);
            const isMain = key === mainKey;
            const active = key === foregroundKey;
            return (
              <div
                key={key}
                className="agent-session-tab"
                data-active={active ? 'true' : undefined}
                data-testid={isMain ? 'composer-tab-main' : 'composer-tab'}
              >
                <button
                  type="button"
                  className="agent-session-tab-btn"
                  aria-pressed={active}
                  onClick={() => onSelect(key)}
                  title={view?.instruction ?? view?.title ?? key}
                >
                  {isMain ? <MessageSquare size={12} /> : view ? <SessionStatusDot status={view.status} /> : null}
                  <span className="agent-session-tab-label">{isMain ? '메인' : view?.title ?? key}</span>
                  {!isMain && view?.unread && <span className="agent-unread-dot" />}
                </button>
                {!isMain && (
                  <button
                    type="button"
                    className="agent-session-tab-close"
                    onClick={() => onCloseTab(key)}
                    title="탭 닫기 (백그라운드 세션 유지)"
                    aria-label={`${view?.title ?? key} 탭 닫기`}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {fg && fg.key !== mainKey && fg.anchorLabel && (
        <div className="agent-anchor-bar" data-testid="composer-anchor-bar">
          <span className="agent-anchor-bar-label">
            {fg.anchorLabel}
            {fg.lifecycle === 'anchor-lost' ? ' (삭제됨)' : ''}
          </span>
          {onRevealAnchor && (
            <button type="button" className="agent-anchor-bar-btn" onClick={() => onRevealAnchor(fg.key)}>
              <LocateFixed size={11} /> 보기
            </button>
          )}
          {onComplete && (
            <button
              type="button"
              className="agent-anchor-bar-btn agent-anchor-bar-complete"
              data-testid="composer-session-complete"
              onClick={() => onComplete(fg.key)}
            >
              <CheckCircle2 size={11} /> 완료
            </button>
          )}
        </div>
      )}
    </div>
  );
}
