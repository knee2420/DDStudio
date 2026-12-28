import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useId, type ReactNode } from 'react';
import './backendCard.css';

const STATUS = { ready: 'neutral', connected: 'success', missing: 'warning', failed: 'danger', checking: 'info' } as const;
export type BackendStatus = keyof typeof STATUS;

export interface BackendCardProps {
  readonly title: string;
  readonly detail: string;
  readonly status: BackendStatus;
  readonly statusText: string;
  /** 다음에 맡길 일에 쓰는 것 */
  readonly selected: boolean;
  /** 비우면 고를 수 없다 */
  readonly onSelect?: () => void;
  readonly children?: ReactNode;
}

/** 에이전트를 돌리는 방법 하나. 모양만 안다 */
export function BackendCard({ title, detail, status, statusText, selected, onSelect, children }: BackendCardProps) {
  const id = useId();
  return (
    <section className="agent-backend" aria-labelledby={id} data-selected={selected || undefined}>
      <header>
        <h3 id={id}>{title}</h3>
        <Badge variant={STATUS[status]}>{statusText}</Badge>
        <Button size="sm" variant={selected ? 'primary' : 'outline'} aria-pressed={selected} disabled={!selected && !onSelect} onClick={onSelect}>{selected ? '쓰는 중' : '이것으로 쓰기'}</Button>
      </header>
      <p className="agent-note">{detail}</p>
      {children}
    </section>
  );
}
