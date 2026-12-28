import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import type { ComposerContextChip, ContextChipRole } from '../headless/composerTypes';
import { AgentThread, type AgentThreadProps } from './AgentThread';
import { ComposerHeader, type ComposerHeaderProps } from './ComposerHeader';
import { ComposerDropOverlay, ContextChipsBar } from './ContextChipsBar';
import { SessionTabs, type SessionTabsProps } from './SessionTabs';
import './agentUi.css';

export interface FullComposerPanelProps extends Omit<AgentThreadProps, 'top'> {
  readonly header: ComposerHeaderProps;
  readonly sessionTabs?: SessionTabsProps;
  readonly settingsBar?: ReactNode;
  readonly skillStrip?: ReactNode;
  readonly stagedBar?: ReactNode;
  readonly attachedContexts?: readonly ComposerContextChip[];
  readonly suggestedContexts?: readonly ComposerContextChip[];
  readonly onRemoveContext?: (id: string) => void;
  readonly onToggleContextRole?: (id: string, nextRole: ContextChipRole) => void;
  readonly onToggleContextPin?: (id: string) => void;
  readonly onAcceptSuggestedContext?: (chip: ComposerContextChip) => void;
  readonly onDropFiles?: (files: readonly File[]) => void;
}

/**
 * Full AI Composer 통합 패널 (`ai-composer/ComposerPanel` + `ComposerTabs` 통합).
 * - SessionTabs(메인 + 기준점 탭 · 기준점 바)
 * - ComposerHeader(권한 모드 · 엔진/모델 · 예열 풀)
 * - AgentThread(스레드 · 대기열 · 중지 · 슬래시/멘션 · 파일 드롭)
 * - 입력창 상단: Staged 검토 바 · SkillStrip · 3슬롯 SettingsBar · ContextChipsBar(대상/참조 · 핀)
 */
export function FullComposerPanel({
  header,
  sessionTabs,
  settingsBar,
  skillStrip,
  stagedBar,
  attachedContexts = [],
  suggestedContexts = [],
  onRemoveContext,
  onToggleContextRole,
  onToggleContextPin,
  onAcceptSuggestedContext,
  onDropFiles,
  aboveComposer,
  onFiles,
  ...threadProps
}: FullComposerPanelProps) {
  const [dropping, setDropping] = useState(false);
  const dragDepth = useRef(0);

  const hasFiles = (dt: DataTransfer | null) => Boolean(dt && Array.from(dt.types).includes('Files'));

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDropping(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDropping(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    dragDepth.current = 0;
    setDropping(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      const files = [...e.dataTransfer.files];
      (onDropFiles ?? onFiles)?.(files);
    }
  };

  const topChrome = (
    <ContextChipsBar
      attached={attachedContexts}
      suggested={suggestedContexts}
      onRemove={onRemoveContext}
      onToggleRole={onToggleContextRole}
      onTogglePin={onToggleContextPin}
      onAcceptSuggested={onAcceptSuggestedContext}
    />
  );

  const above = (
    <>
      {stagedBar}
      {aboveComposer}
      {skillStrip}
      {settingsBar}
    </>
  );

  return (
    <div
      className="agent-full-composer"
      data-testid="full-composer-panel"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <ComposerDropOverlay visible={dropping} />
      {sessionTabs && <SessionTabs {...sessionTabs} />}
      <ComposerHeader {...header} />
      <div className="agent-full-composer-thread">
        <AgentThread {...threadProps} top={topChrome} aboveComposer={above} onFiles={onFiles ?? onDropFiles} />
      </div>
    </div>
  );
}
