import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { RichToolMeta, ToolEntityTarget, TurnMeta } from '../headless/composerTypes';
import type { ToolRecord } from '../headless/types';
import './agentUi.css';

export interface RichToolCardProps {
  readonly tool: ToolRecord;
  readonly meta?: RichToolMeta;
  readonly onApprove?: (callId: string) => void;
  readonly onDeny?: (callId: string) => void;
  readonly onClickTarget?: (target: ToolEntityTarget) => void;
}

/**
 * Full AI Composer 도구 실행 카드 (`ai-composer/ComposerPanel.tsx` ToolCallCard 대응).
 * - 상태 아이콘 · 이름 · 요약 · `서버`/`즉시` 배지 · `read/ui/stage/write` risk 배지
 * - 클릭 가능한 타겟 엔티티 칩 · 인라인 허용/거부 · `arguments`/`result` JSON 펼치기
 */
export function RichToolCard({ tool, meta, onApprove, onDeny, onClickTarget }: RichToolCardProps) {
  const [open, setOpen] = useState(false);
  const awaiting = Boolean(meta?.awaitingApproval);
  const denied = Boolean(meta?.denied);
  const risk = meta?.risk ?? 'read';

  const statusTone = awaiting
    ? 'awaiting'
    : denied || tool.status === 'failed'
      ? 'error'
      : tool.status === 'done'
        ? 'done'
        : 'running';

  return (
    <div className="agent-rich-tool" data-testid="composer-tool-card" data-status={statusTone}>
      <Pressable className="agent-rich-tool-head" onClick={() => setOpen((v) => !v)}>
        {statusTone === 'done' ? (
          <CheckCircle2 size={14} className="agent-rich-tool-icon-done" />
        ) : statusTone === 'error' ? (
          <XCircle size={14} className="agent-rich-tool-icon-err" />
        ) : statusTone === 'awaiting' ? (
          <ShieldAlert size={14} className="agent-rich-tool-icon-warn" />
        ) : (
          <Loader2 size={14} className="agent-spin" />
        )}
        <span className="agent-tool-name">{tool.name}</span>
        {meta?.summary && <span className="agent-rich-tool-summary">{meta.summary}</span>}
        <span className="agent-rich-tool-badges">
          {meta?.server && <Badge variant="neutral">서버</Badge>}
          {meta?.async && <Badge variant="neutral">즉시</Badge>}
          <Badge variant={risk === 'write' || risk === 'stage' ? 'warning' : 'neutral'}>{risk.toUpperCase()}</Badge>
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </span>
      </Pressable>

      {meta?.targets && meta.targets.length > 0 && (
        <div className="agent-rich-tool-targets">
          {meta.targets.map((t, idx) => (
            <Pressable
              key={`${t.kind}:${t.id}:${idx}`}
              className="agent-entity-chip"
              onClick={() => onClickTarget?.(t)}
            >
              <span>{t.kind}</span>
              <strong>{t.label ?? t.id}</strong>
            </Pressable>
          ))}
        </div>
      )}

      {awaiting && (onApprove || onDeny) && (
        <div className="agent-rich-tool-approval">
          <span>이 도구를 실행할까요?</span>
          <div className="agent-approval-actions">
            {onApprove && (
              <Button size="xs" variant="primary" onClick={() => onApprove(tool.callId)}>
                허용
              </Button>
            )}
            {onDeny && (
              <Button size="xs" variant="outline" onClick={() => onDeny(tool.callId)}>
                거부
              </Button>
            )}
          </div>
        </div>
      )}

      {open && (
        <div className="agent-rich-tool-body">
          <div>
            <div className="agent-json-label">arguments</div>
            <pre className="agent-json-pre">{JSON.stringify(tool.input, null, 2)}</pre>
          </div>
          {tool.output !== undefined && (
            <div>
              <div className="agent-json-label">result</div>
              <pre className="agent-json-pre">
                {typeof tool.output === 'string' ? tool.output : JSON.stringify(tool.output, null, 2)}
              </pre>
            </div>
          )}
          {tool.error && <div className="agent-error">{tool.error}</div>}
        </div>
      )}
    </div>
  );
}

/** 답변 하단 턴 메타데이터 (`model · 첫 토큰 0.4s · 1.2s · in 640 / out 280`). */
export function TurnMetaLine({ meta }: { readonly meta: TurnMeta }) {
  return (
    <div className="agent-turn-meta" data-testid="composer-turn-meta">
      <span>{meta.model}</span>
      {meta.firstTokenMs !== undefined && <span> · 첫 토큰 {(meta.firstTokenMs / 1000).toFixed(1)}s</span>}
      {meta.durationMs !== undefined && <span> · {(meta.durationMs / 1000).toFixed(1)}s</span>}
      {meta.inputTokens !== undefined && (
        <span>
          {' '}
          · in {meta.inputTokens} / out {meta.outputTokens ?? 0}
          {meta.cachedTokens ? ` (cached ${meta.cachedTokens})` : ''}
        </span>
      )}
    </div>
  );
}
