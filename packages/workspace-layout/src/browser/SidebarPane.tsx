import { Button } from 'design-kit/core/inputs/button';
import { ScrollArea } from 'design-kit/core/layout/scroll-area';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export interface SidebarPaneProps {
  side: 'left' | 'right';
  title: string;
  width: number;
  onClose?: () => void;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function SidebarPane({ side, title, width, onClose, headerActions, children }: SidebarPaneProps) {
  return (
    <aside
      className={`dd-ws-sidebar dd-ws-sidebar--${side}`}
      style={{ width: `${width}px` }}
      aria-label={title}
    >
      <div className="dd-ws-sidebar-header">
        <span>{title}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          {headerActions}
          {onClose && (
            <Button size="xs" variant="ghost" aria-label={`${title} 닫기`} onClick={onClose}>
              <X size={13} />
            </Button>
          )}
        </div>
      </div>
      <ScrollArea.Root className="dd-ws-sidebar-body">
        <ScrollArea.Viewport>
          <ScrollArea.Content>{children}</ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical">
          <ScrollArea.Thumb />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </aside>
  );
}
