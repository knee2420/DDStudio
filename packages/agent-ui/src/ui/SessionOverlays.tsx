import { Button } from 'design-kit/core/inputs/button';
import { AlertTriangle, CheckCircle2, Send, Sparkles, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { CompletionConfirmState, SessionToastItem } from '../headless/composerTypes';
import './agentUi.css';

export function SessionToasts({
  toasts,
  onOpen,
  onDismiss,
}: {
  readonly toasts: readonly SessionToastItem[];
  readonly onOpen: (sessionKey: string) => void;
  readonly onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="agent-toasts" data-testid="session-toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="agent-toast" data-tone={t.tone}>
          <span className="agent-toast-icon" aria-hidden>
            {t.tone === 'error' ? <XCircle size={15} /> : t.tone === 'attention' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          </span>
          <button type="button" className="agent-toast-body" onClick={() => onOpen(t.sessionKey)}>
            <strong>{t.title}</strong>
            <span>{t.message}</span>
          </button>
          <button type="button" className="agent-dash-icon-btn" onClick={() => onDismiss(t.id)} aria-label="닫기">
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function CompletionConfirm({
  request,
  onKeepAndComplete,
  onDiscardAndComplete,
  onCancel,
}: {
  readonly request: CompletionConfirmState | null;
  readonly onKeepAndComplete: () => void;
  readonly onDiscardAndComplete: () => void;
  readonly onCancel: () => void;
}) {
  if (!request) return null;
  return (
    <div className="agent-dialog-backdrop" role="dialog" aria-modal="true" aria-label="세션 완료 확인" onKeyDown={(event) => event.key === 'Escape' && onCancel()}>
      <div className="agent-dialog-card">
        <div className="agent-dialog-title">
          <AlertTriangle size={15} />
          <strong>검토하지 않은 변경안 {request.reviewCount}건이 있습니다</strong>
        </div>
        <p className="agent-note">
          <strong>{request.title}</strong> 세션을 완료하면 진행 중인 실행이 종료됩니다. 남아 있는 변경안을 어떻게 처리할까요?
        </p>
        <div className="agent-dialog-actions">
          <Button size="sm" variant="ghost" autoFocus onClick={onCancel}>
            취소
          </Button>
          <Button size="sm" variant="outline" onClick={onDiscardAndComplete}>
            변경안 버리고 완료
          </Button>
          <Button size="sm" variant="primary" onClick={onKeepAndComplete}>
            변경안 남기고 완료
          </Button>
        </div>
      </div>
    </div>
  );
}

export function DirectivePromptDialog({
  open,
  targetLabel,
  onSubmit,
  onClose,
}: {
  readonly open: boolean;
  readonly targetLabel: string;
  readonly onSubmit: (prompt: string) => void;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState('');
  if (!open) return null;
  return (
    <div className="agent-dialog-backdrop" role="dialog" aria-modal="true" aria-label="AI Direct 지시">
      <div className="agent-dialog-card">
        <div className="agent-dialog-title">
          <Sparkles size={15} />
          <strong>AI Direct · {targetLabel}</strong>
        </div>
        <p className="agent-note">백그라운드 기준점 세션으로 실행되며, 완료되거나 검토가 필요할 때 알림으로 알려줍니다.</p>
        <form
          className="agent-directive-form"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = text.trim();
            if (!clean) return;
            onSubmit(clean);
            setText('');
            onClose();
          }}
        >
          <input
            className="agent-settings-search"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="지시 내용을 입력하세요..."
          />
          <div className="agent-dialog-actions">
            <Button size="sm" variant="ghost" type="button" onClick={onClose}>
              취소
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}>
              <Send size={12} /> 백그라운드 실행
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
