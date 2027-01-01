import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import './completionList.css';

export interface CompletionEntry {
  key: string;
  label: string;
  detail?: string;
  icon?: ReactNode;
  /** 묶음 이름. 앞 항목과 다르면 제목으로 보인다 */
  group?: string;
}

export interface CompletionListHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

interface CompletionListProps {
  entries: CompletionEntry[];
  onSelect: (index: number) => void;
  ref?: Ref<CompletionListHandle>;
}

/** `/`, `[[`, `@`, `#`가 함께 쓰는 목록. 화살표로 고르고 Enter나 Tab으로 넣는다 */
export function CompletionList({ entries, onSelect, ref }: CompletionListProps) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const keys = entries.map((entry) => entry.key).join('\n');

  useEffect(() => setActive(0), [keys]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, keys]);

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (entries.length === 0) return false;
      if (event.key === 'ArrowDown') setActive((active + 1) % entries.length);
      else if (event.key === 'ArrowUp') setActive((active - 1 + entries.length) % entries.length);
      else if (event.key === 'Enter' || event.key === 'Tab') onSelect(Math.min(active, entries.length - 1));
      else return false;
      return true;
    },
  }));

  return (
    <div className="dd-completion" role="listbox" ref={list}>
      {entries.map((entry, index) => (
        <div key={entry.key} role="presentation">
          {entry.group && entry.group !== entries[index - 1]?.group && <div className="dd-completion-group">{entry.group}</div>}
          <Pressable
            role="option"
            aria-selected={index === active}
            onMouseMove={() => setActive(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(index)}
          >
            {entry.icon && <span className="dd-completion-icon" aria-hidden>{entry.icon}</span>}
            <span>{entry.label}</span>
            {entry.detail && <small>{entry.detail}</small>}
          </Pressable>
        </div>
      ))}
    </div>
  );
}
