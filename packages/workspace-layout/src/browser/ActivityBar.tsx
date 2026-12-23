import { Button } from 'design-kit/core/inputs/button';
import { Tooltip } from 'design-kit/core/overlays/tooltip';
import type { ReactNode } from 'react';

export interface ActivityBarItem {
  id: string;
  label: string;
  icon: ReactNode;
}

export interface ActivityBarProps {
  items: ActivityBarItem[];
  activeId: string;
  open: boolean;
  onSelect: (id: string) => void;
  footerItems?: ReactNode;
}

export function ActivityBar({ items, activeId, open, onSelect, footerItems }: ActivityBarProps) {
  return (
    <aside className="dd-ws-activity-bar" aria-label="활동 표시줄">
      <div className="dd-ws-activity-group">
        {items.map((item) => {
          const isActive = open && item.id === activeId;
          return (
            <Tooltip.Root key={item.id}>
              <Tooltip.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="dd-ws-activity-btn"
                    data-active={isActive}
                    aria-label={item.label}
                    aria-pressed={isActive}
                    onClick={() => onSelect(item.id)}
                  >
                    {item.icon}
                  </Button>
                }
              />
              <Tooltip.Portal>
                <Tooltip.Positioner side="right">
                  <Tooltip.Popup>{item.label}</Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          );
        })}
      </div>
      {footerItems && <div className="dd-ws-activity-group">{footerItems}</div>}
    </aside>
  );
}
