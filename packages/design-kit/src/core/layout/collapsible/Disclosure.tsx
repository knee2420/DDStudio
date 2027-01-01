import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Collapsible } from './Collapsible';

export interface DisclosureProps {
  /** 늘 보이는 한 줄. 눌러서 펼친다 */
  summary: ReactNode;
  /** 줄 끝의 단추들. 눌러도 펼쳐지지 않는다 */
  actions?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  'aria-label'?: string;
  className?: string;
  children: ReactNode;
}

/** 한 줄을 눌러 아래를 펼친다. 글 가운데에 다른 단추가 있으면 Collapsible의 조각을 직접 짠다 */
export function Disclosure({ summary, actions, defaultOpen, open, onOpenChange, className, children, ...props }: DisclosureProps) {
  const trigger = (
    <Collapsible.Trigger className="dd-disclosure-summary">
      <ChevronRight size={13} className="dd-disclosure-mark" aria-hidden />
      {summary}
    </Collapsible.Trigger>
  );
  return (
    <Collapsible className={className} defaultOpen={defaultOpen} open={open} onOpenChange={onOpenChange} role={props['aria-label'] ? 'group' : undefined} {...props}>
      {actions ? <div className="dd-disclosure-head">{trigger}{actions}</div> : trigger}
      <Collapsible.Panel>{children}</Collapsible.Panel>
    </Collapsible>
  );
}
