import { Button } from 'design-kit/core/inputs/button';
import { ArrowUp, Check, ChevronUp, ClipboardCopy, MessageSquareShare, MoreHorizontal, Sparkles, Wand2, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_INLINE_QUICK_ACTIONS, type InlineQuickAction } from '../headless/composerTypes';
import './agentUi.css';

export interface InlineSelectionBarProps {
  readonly countLabel: string;
  readonly count: number;
  readonly plainText?: string;
  readonly quickActions?: readonly InlineQuickAction[];
  readonly onAiDirect: (prompt: string) => void;
  readonly onAttachToComposer: () => void;
  readonly onClear?: () => void;
}

type Stage = 'icon' | 'menu' | 'ai';

/**
 * Markdown · Outline 선택 영역 인라인 3단계 AI 바 (`⋯` → `menu` → `ai`).
 */
export function InlineSelectionBar({
  countLabel,
  count,
  plainText,
  quickActions = DEFAULT_INLINE_QUICK_ACTIONS,
  onAiDirect,
  onAttachToComposer,
  onClear,
}: InlineSelectionBarProps) {
  const [stage, setStage] = useState<Stage>('icon');
  const [prompt, setPrompt] = useState('');
  const [copied, setCopied] = useState(false);

  const send = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    onAiDirect(clean);
    setPrompt('');
    setStage('icon');
  };

  return (
    <div className="agent-inline-bar" data-testid="inline-selection-ai-bar" data-stage={stage}>
      {stage === 'icon' && (
        <button
          type="button"
          className="agent-inline-trigger"
          onClick={() => setStage('menu')}
          title={`선택 도구 · ${countLabel}`}
        >
          <MoreHorizontal size={15} />
          <span className="agent-inline-badge">{count}</span>
        </button>
      )}

      {stage === 'menu' && (
        <div className="agent-inline-menu">
          <Button size="xs" variant="primary" onClick={() => setStage('ai')}>
            <Wand2 size={12} /> AI Direct
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              onAttachToComposer();
              setStage('icon');
            }}
          >
            <MessageSquareShare size={12} /> Composer 첨부
          </Button>
          {plainText !== undefined && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(plainText);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
            >
              {copied ? <Check size={12} /> : <ClipboardCopy size={12} />} {copied ? '복사됨' : '복사'}
            </Button>
          )}
          <button type="button" className="agent-dash-icon-btn" onClick={() => setStage('icon')} aria-label="접기">
            <X size={12} />
          </button>
        </div>
      )}

      {stage === 'ai' && (
        <div className="agent-inline-ai">
          <div className="agent-inline-actions">
            <span className="agent-inline-pill">
              <Sparkles size={11} /> {countLabel}
            </span>
            {quickActions.map((act) => (
              <Button key={act.id} size="xs" variant="ghost" onClick={() => send(act.instruction)}>
                {act.label}
              </Button>
            ))}
            <button type="button" className="agent-dash-icon-btn" onClick={() => setStage('icon')} aria-label="접기">
              <ChevronUp size={12} />
            </button>
            {onClear && (
              <button
                type="button"
                className="agent-dash-icon-btn"
                onClick={() => {
                  setStage('icon');
                  onClear();
                }}
                aria-label="선택 해제"
              >
                <X size={12} />
              </button>
            )}
          </div>
          <form
            className="agent-inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              send(prompt);
            }}
          >
            <input
              className="agent-settings-search"
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`${countLabel}에 AI Direct 지시 — 백그라운드 실행`}
            />
            <Button size="xs" variant="primary" type="submit" disabled={!prompt.trim()}>
              <ArrowUp size={12} /> 던지기
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
