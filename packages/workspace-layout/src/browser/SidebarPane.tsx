import { Button } from 'design-kit/core/inputs/button';
import { ScrollArea } from 'design-kit/core/layout/scroll-area';
import { X } from 'lucide-react';
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

const MIN_WIDTH = 180;
const MAX_WIDTH = 720;
const KEY_STEP = 16;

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
  const drag = useRef<{ x: number; width: number } | null>(null);
  const resize = (next: number) => onResize?.(Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next))));
  const outward = side === 'left' ? 1 : -1;
  return (
    <aside
      className={`dd-ws-sidebar dd-ws-sidebar--${side}`}
      style={{ width: `${width}px` }}
      aria-label={title}
    >
      {onResize && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`${title} 너비`}
          aria-valuenow={width}
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          tabIndex={0}
          className="dd-ws-sidebar-resize"
          onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, width };
          }}
          onPointerMove={(event) => drag.current && resize(drag.current.width + (event.clientX - drag.current.x) * outward)}
          onPointerUp={() => void (drag.current = null)}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key === 'ArrowRight') resize(width + KEY_STEP * outward);
            if (event.key === 'ArrowLeft') resize(width - KEY_STEP * outward);
          }}
        />
      )}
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
