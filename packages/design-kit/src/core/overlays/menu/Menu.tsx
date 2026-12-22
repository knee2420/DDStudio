import type { ReactNode } from 'react';
import './menu.css';

export interface MenuEntry {
  id: string;
  label: string;
  group?: string;
  icon?: ReactNode;
  detail?: string;
  disabled?: boolean;
}

export interface MenuProps {
  entries: MenuEntry[];
  activeIndex?: number;
  emptyLabel?: string;
  ariaLabel?: string;
  className?: string;
  onActiveChange?: (index: number) => void;
  onSelect: (entry: MenuEntry, index: number) => void;
}

/** 그룹 헤더·아이콘·보조문구·활성 항목 강조를 지원하는 공용 선택 목록 (/, [[, @, #, 블록 메뉴 공용) */
export function Menu({
  entries,
  activeIndex = 0,
  emptyLabel = '항목이 없습니다',
  ariaLabel,
  className,
  onActiveChange,
  onSelect,
}: MenuProps) {
  let lastGroup: string | undefined;

  return (
    <div
      role="listbox"
      aria-label={ariaLabel}
      className={className ? `dk-menu ${className}` : 'dk-menu'}
    >
      {entries.length === 0 ? (
        <div className="dk-menu-empty">{emptyLabel}</div>
      ) : (
        entries.map((entry, index) => {
          const showGroup = entry.group !== undefined && entry.group !== lastGroup;
          lastGroup = entry.group;
          return (
            <div key={entry.id}>
              {showGroup && <div className="dk-menu-group">{entry.group}</div>}
              <button
                type="button"
                role="option"
                disabled={entry.disabled}
                aria-selected={index === activeIndex}
                className="dk-menu-item"
                onMouseEnter={() => onActiveChange?.(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(entry, index)}
              >
                {entry.icon !== undefined && <span className="dk-menu-icon">{entry.icon}</span>}
                <span className="dk-menu-label">{entry.label}</span>
                {entry.detail && <span className="dk-menu-detail">{entry.detail}</span>}
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}
