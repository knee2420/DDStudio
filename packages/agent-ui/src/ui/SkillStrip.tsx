import { IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Brain, Loader2, X } from 'lucide-react';
import type { SkillStripItem } from '../headless/composerTypes';
import './agentUi.css';

export interface SkillStripProps {
  readonly enabled: boolean;
  readonly label?: string;
  readonly slashHint?: string;
  readonly items: readonly SkillStripItem[];
  readonly onToggleEnabled: (enabled: boolean) => void;
  readonly onToggleExclude: (id: string, excluded: boolean) => void;
  readonly onRestoreAll?: () => void;
}

/**
 * 옵트인 스킬 스트립 (`DeckSkillStrip.tsx` 일반화).
 * 켜면 활성 포커스와 매칭된 지식 덱/스킬이 칩으로 나타나며, 개별 제외(`×`) 및 복원이 가능하다.
 */
export function SkillStrip({
  enabled,
  label = '지식 덱 분석',
  slashHint = '/지식덱',
  items,
  onToggleEnabled,
  onToggleExclude,
  onRestoreAll,
}: SkillStripProps) {
  if (!enabled) {
    return (
      <div className="agent-skill-strip" data-testid="skill-strip" data-enabled="false">
        <Pressable className="agent-skill-optin-btn" onClick={() => onToggleEnabled(true)}>
          <Brain size={12} />
          <span>{label} 켜기</span>
          <span className="agent-settings-meta">{slashHint}</span>
        </Pressable>
      </div>
    );
  }

  const active = items.filter((i) => !i.excluded);
  const excludedCount = items.length - active.length;

  return (
    <div className="agent-skill-strip" data-testid="skill-strip" data-enabled="true">
      <span className="agent-skill-title">
        <Brain size={12} /> {label}
      </span>
      <div className="agent-skill-chips">
        {active.length === 0 ? (
          <span className="agent-note">매칭된 항목이 없습니다</span>
        ) : (
          active.map((item) => (
            <span key={item.id} className="agent-mini-chip" data-status={item.status}>
              {(item.status === 'indexing' || item.status === 'queued') && <Loader2 size={10} className="agent-spin" />}
              <span>{item.title}</span>
              {item.status === 'indexing' && item.progress !== undefined && <span>{item.progress}%</span>}
              <Pressable
                aria-label={`${item.title} 빼기`}
                onClick={() => onToggleExclude(item.id, true)}
              >
                <X size={10} />
              </Pressable>
            </span>
          ))
        )}
        {excludedCount > 0 && onRestoreAll && (
          <Pressable className="agent-skill-link" onClick={onRestoreAll}>
            제외 {excludedCount}건 복원
          </Pressable>
        )}
      </div>
      <IconButton size="xs" onClick={() => onToggleEnabled(false)} label="끄기" title="스킬 끄기">
        <X size={12} />
      </IconButton>
    </div>
  );
}
