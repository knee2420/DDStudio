import { Badge } from 'design-kit/core/display/badge';
import { IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
import {
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Cpu,
  Eye,
  Hand,
  MessageSquarePlus,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ComposerEngineState, ComposerPermissionMode } from '../headless/composerTypes';
import './agentUi.css';

const MODE_META: Record<
  ComposerPermissionMode,
  { readonly label: string; readonly hint: string; readonly Icon: typeof ShieldCheck }
> = {
  'auto-stage': {
    label: '자동 제출',
    hint: '변경안은 Staged 대기열로 자동 제출하고, 직접 쓰기만 확인합니다',
    Icon: ShieldCheck,
  },
  ask: {
    label: '매번 확인',
    hint: '문서 변경안을 낼 때마다 사용자 승인을 요청합니다',
    Icon: Hand,
  },
  plan: {
    label: '계획만',
    hint: '읽기 · 분석 · 계획 수립만 하고 문서를 수정하지 않습니다',
    Icon: Eye,
  },
};

export interface ComposerHeaderProps {
  readonly title?: string;
  readonly sessionId?: string | null;
  readonly permissionMode: ComposerPermissionMode;
  readonly onChangePermissionMode: (mode: ComposerPermissionMode) => void;
  readonly engine: ComposerEngineState;
  readonly onChangeEngine: (provider: string, model: string) => void;
  readonly onNewSession?: () => void;
  readonly actions?: ReactNode;
}

/**
 * AI Composer 상단 헤더 (`ai-composer/ComposerPanel.tsx` ComposerHeader 대응).
 * - 기본 접이식 1줄 요약(`권한 모드 · 모델명`), 클릭 시 엔진/모델/예열 풀/권한 모드 제어 펼침
 */
export function ComposerHeader({
  title = 'AI 도우미',
  sessionId,
  permissionMode,
  onChangePermissionMode,
  engine,
  onChangeEngine,
  onNewSession,
  actions,
}: ComposerHeaderProps) {
  const [expanded, setExpanded] = useState(false);
  const activeProvider = engine.providers.find((p) => p.id === engine.provider) ?? engine.providers[0];
  const models = activeProvider?.models ?? [];
  const currentModelName = models.find((m) => m.id === engine.model)?.name ?? engine.model;
  const ModeIcon = MODE_META[permissionMode].Icon;
  const open = expanded || Boolean(engine.error);

  return (
    <div className="agent-composer-header" data-testid="composer-header">
      <div className="agent-composer-header-top">
        <div className="agent-composer-header-brand">
          <span className="agent-composer-brand-icon" aria-hidden>
            <Sparkles size={13} />
          </span>
          <strong className="agent-composer-brand-title">{title}</strong>
          {sessionId && <code className="agent-composer-session-id">{sessionId.slice(-6)}</code>}
        </div>
        <div className="agent-composer-header-actions">
          {onNewSession && (
            <IconButton size="xs" onClick={onNewSession} label="새 대화">
              <MessageSquarePlus size={14} />
            </IconButton>
          )}
          {actions}
        </div>
      </div>

      <Pressable
        className="agent-composer-summary-toggle"
        data-testid="composer-engine-toggle"
        aria-expanded={open}
        onClick={() => setExpanded((v) => !v)}
      >
        <ModeIcon size={12} aria-hidden />
        <span className="agent-composer-summary-text">
          {MODE_META[permissionMode].label} · {engine.offline ? '오프라인' : currentModelName}
        </span>
        {engine.warmPool && engine.warmPool.ready > 0 && !engine.offline && (
          <Badge variant="success">예열 {engine.warmPool.ready}</Badge>
        )}
        <span className="agent-composer-summary-caret">
          {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </span>
      </Pressable>

      {open && (
        <div className="agent-composer-controls">
          {engine.offline ? (
            <Badge variant="warning">
              <CircleDashed size={12} /> 오프라인 모드
            </Badge>
          ) : (
            <>
              <OptionSelect
                label="실행 엔진"
                value={engine.provider}
                options={engine.providers.map((p) => ({ value: p.id, label: p.label }))}
                onChange={(id) => {
                  const nextProvider = engine.providers.find((p) => p.id === id);
                  const firstModel = nextProvider?.models[0]?.id;
                  if (nextProvider && firstModel) onChangeEngine(nextProvider.id, firstModel);
                }}
              />

              <OptionSelect
                label="모델"
                className="agent-composer-select-grow"
                value={engine.model}
                options={[
                  ...(models.some((m) => m.id === engine.model) ? [] : [{ value: engine.model, label: engine.model }]),
                  ...models.map((m) => ({ value: m.id, label: m.name })),
                ]}
                onChange={(model) => onChangeEngine(engine.provider, model)}
              />

              <span
                className="agent-composer-warm-pill"
                data-warm={engine.warmPool && engine.warmPool.ready > 0 ? 'ready' : 'idle'}
                title={
                  engine.warmPool
                    ? engine.warmPool.ready > 0
                      ? `예열된 세션 ${engine.warmPool.ready}개 대기 중`
                      : `예열 중 (${engine.warmPool.warming})`
                    : 'API 엔진'
                }
              >
                {engine.warmPool ? <Zap size={12} /> : <Cpu size={12} />}
              </span>
            </>
          )}

          <OptionSelect
            label="권한 모드"
            title={MODE_META[permissionMode].hint}
            value={permissionMode}
            options={(Object.keys(MODE_META) as ComposerPermissionMode[]).map((mode) => ({ value: mode, label: MODE_META[mode].label }))}
            onChange={onChangePermissionMode}
          />
        </div>
      )}

      {engine.error && <div className="agent-error">연결 오류: {engine.error}</div>}
    </div>
  );
}
