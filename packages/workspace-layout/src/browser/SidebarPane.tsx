import { IconButton } from 'design-kit/core/inputs/button';
import { ResizeHandle } from 'design-kit/core/layout/resize-handle';
import { ScrollArea } from 'design-kit/core/layout/scroll-area';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

const MIN_WIDTH = 180;
const MAX_WIDTH = 720;

export interface SidebarPaneProps {
  side: 'left' | 'right';
  title: string;
  width: number;
  onClose?: () => void;
  /** 주면 가장자리를 끌어 너비를 바꿀 수 있다 */
  onResize?: (width: number) => void;
  headerActions?: ReactNode;
  /** 스크롤하지 않고 맨 아래에 남는 것 */
  footer?: ReactNode;
  children: ReactNode;
}

export function SidebarPane({ side, title, width, onClose, onResize, headerActions, footer, children }: SidebarPaneProps) {
  return (
    <aside
      className={`dd-ws-sidebar dd-ws-sidebar--${side}`}
      style={{ width: `${width}px` }}
      aria-label={title}
    >
      {onResize && (
        <ResizeHandle label={`${title} 너비`} edge={side === 'left' ? 'right' : 'left'} value={width} min={MIN_WIDTH} max={MAX_WIDTH} onChange={onResize} />
      )}
      <div className="dd-ws-sidebar-header">
        <span>{title}</span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          {headerActions}
          {onClose && (
            <IconButton size="xs" label={`${title} 닫기`} onClick={onClose}>
              <X size={13} />
            </IconButton>
          )}
        </div>
      </div>
      <ScrollArea.Root className="dd-ws-sidebar-body">
        <ScrollArea.Viewport>
          <ScrollArea.Content className="dd-ws-sidebar-content">{children}</ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical">
          <ScrollArea.Thumb />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
      {footer && <div className="dd-ws-sidebar-footer">{footer}</div>}
    </aside>
  );
}
