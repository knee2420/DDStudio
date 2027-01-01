import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Dialog } from 'design-kit/core/overlays/dialog';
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
          <Pressable className="agent-toast-body" onClick={() => onOpen(t.sessionKey)}>
            <strong>{t.title}</strong>
            <span>{t.message}</span>
          </Pressable>
          <IconButton size="xs" onClick={() => onDismiss(t.id)} label="닫기">
            <X size={13} />
          </IconButton>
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
  // 닫히는 동안에도 묻던 글이 남게 마지막 것을 둔다
  const [shown, setShown] = useState(request);
  if (request && request !== shown) setShown(request);
  return (
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title className="agent-dialog-title">
              <AlertTriangle size={15} /> 검토하지 않은 변경안 {shown?.reviewCount}건이 있습니다
            </AlertDialog.Title>
            <AlertDialog.Description>
              <strong>{shown?.title}</strong> 세션을 완료하면 진행 중인 실행이 종료됩니다. 남아 있는 변경안을 어떻게 처리할까요?
            </AlertDialog.Description>
            <AlertDialog.Footer>
              <AlertDialog.Close render={<Button size="sm" variant="ghost" />}>취소</AlertDialog.Close>
              <Button size="sm" variant="outline" onClick={onDiscardAndComplete}>변경안 버리고 완료</Button>
              <Button size="sm" variant="primary" onClick={onKeepAndComplete}>변경안 남기고 완료</Button>
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog>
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
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup>
            <Dialog.Title className="agent-dialog-title">
              <Sparkles size={15} /> AI Direct · {targetLabel}
            </Dialog.Title>
            <Dialog.Description>백그라운드 기준점 세션으로 실행되며, 완료되거나 검토가 필요할 때 알림으로 알려줍니다.</Dialog.Description>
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
              <Input autoFocus aria-label="지시 내용" value={text} onChange={(e) => setText(e.target.value)} placeholder="지시 내용을 입력하세요..." />
              <div className="agent-dialog-actions">
                <Button size="sm" variant="ghost" type="button" onClick={onClose}>취소</Button>
                <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}>
                  <Send size={12} /> 백그라운드 실행
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog>
  );
}
