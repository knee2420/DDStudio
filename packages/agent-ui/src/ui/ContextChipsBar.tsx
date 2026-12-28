import { FileText, Folder, ListTree, Paperclip, Pin, Plus, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { ComposerContextChip, ContextChipRole } from '../headless/composerTypes';
import './agentUi.css';

export interface ContextChipsBarProps {
  readonly attached: readonly ComposerContextChip[];
  readonly suggested?: readonly ComposerContextChip[];
  readonly onRemove?: (id: string) => void;
  readonly onToggleRole?: (id: string, nextRole: ContextChipRole) => void;
  readonly onTogglePin?: (id: string) => void;
  readonly onAcceptSuggested?: (chip: ComposerContextChip) => void;
  readonly collapseThreshold?: number;
}

function ChipIcon({ kind }: { kind: ComposerContextChip['kind'] }) {
  switch (kind) {
    case 'outline':
      return <ListTree size={11} />;
    case 'folder':
      return <Folder size={11} />;
    case 'skill':
      return <Sparkles size={11} />;
    default:
      return <FileText size={11} />;
  }
}

/**
 * 첨부 · 제안 컨텍스트 칩 바 (`대상`/`참조` 역할 전환, `📌` 핀 고정, `+외 N개` 접기 지원).
 */
export function ContextChipsBar({
  attached,
  suggested = [],
  onRemove,
  onToggleRole,
  onTogglePin,
  onAcceptSuggested,
  collapseThreshold = 5,
}: ContextChipsBarProps) {
  const [expanded, setExpanded] = useState(false);
  if (attached.length === 0 && suggested.length === 0) return null;

  const shouldCollapse = attached.length > collapseThreshold;
  const visible = shouldCollapse && !expanded ? attached.slice(0, 4) : attached;
  const hiddenCount = attached.length - visible.length;

  return (
    <div className="agent-context-bar" data-testid="composer-context-bar">
      {visible.map((chip) => (
        <span
          key={chip.id}
          className="agent-context-chip"
          data-role={chip.role}
          data-pinned={chip.pinned ? 'true' : undefined}
          title={chip.hint ?? chip.label}
        >
          <ChipIcon kind={chip.kind} />
          <span className="agent-context-chip-label">{chip.handle ? `${chip.handle} ${chip.label}` : `@${chip.label}`}</span>
          {onToggleRole && (
            <button
              type="button"
              className="agent-context-role-btn"
              onClick={() => onToggleRole(chip.id, chip.role === 'target' ? 'reference' : 'target')}
              title="클릭하여 대상 / 참조 역할 전환"
            >
              {chip.role === 'target' ? '대상' : '참조'}
            </button>
          )}
          {chip.pinnable && onTogglePin && (
            <button
              type="button"
              className="agent-context-icon-btn"
              data-pinned={chip.pinned ? 'true' : undefined}
              onClick={() => onTogglePin(chip.id)}
              aria-label={chip.pinned ? '고정 해제' : '작업 범위로 고정'}
              title={chip.pinned ? '고정 해제' : '작업 범위로 고정'}
            >
              <Pin size={10} />
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              className="agent-context-icon-btn"
              onClick={() => onRemove(chip.id)}
              aria-label={`${chip.label} 빼기`}
            >
              <X size={10} />
            </button>
          )}
        </span>
      ))}

      {shouldCollapse && (
        <button type="button" className="agent-context-more" onClick={() => setExpanded((v) => !v)}>
          {expanded ? '접기 ▴' : `+외 ${hiddenCount}개 ▾`}
        </button>
      )}

      {suggested.map((chip) => (
        <button
          key={`sug:${chip.id}`}
          type="button"
          className="agent-context-chip agent-context-chip-suggested"
          onClick={() => onAcceptSuggested?.(chip)}
          title={`클릭하여 첨부: ${chip.hint ?? chip.label}`}
        >
          <Plus size={10} />
          <ChipIcon kind={chip.kind} />
          <span className="agent-context-chip-label">{chip.label}</span>
        </button>
      ))}
    </div>
  );
}

export function ComposerDropOverlay({ visible }: { readonly visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="agent-drop-overlay" data-testid="composer-drop-overlay">
      <Paperclip size={22} />
      <strong>여기에 놓아 첨부</strong>
      <span>파일 · 폴더 · Markdown/Outline 선택 항목이 컨텍스트 칩으로 붙습니다. 칩에서 대상 · 참조 역할을 전환할 수 있습니다.</span>
    </div>
  );
}
