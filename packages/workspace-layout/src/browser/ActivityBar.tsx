import { Button } from 'design-kit/core/inputs/button';
import { Tooltip } from 'design-kit/core/overlays/tooltip';
import type { ReactNode } from 'react';

export interface ActivityBarItem {
  id: string;
  label: string;
  icon: ReactNode;
  /** 아이콘에 겹쳐 보일 개수. 0이면 보이지 않는다 */
  count?: number;
}

export interface ActivityBarProps {
  items: ActivityBarItem[];
  activeId: string;
  open: boolean;
  onSelect: (id: string) => void;
  headerItems?: ReactNode;
  footerItems?: ReactNode;
}

export function ActivityBar({ items, activeId, open, onSelect, headerItems, footerItems }: ActivityBarProps) {
  return (
    <aside className="dd-ws-activity-bar" aria-label="활동 표시줄">
      <div className="dd-ws-activity-group">
        {headerItems}
        {items.map((item) => {
          const name = item.count ? `${item.label} (${item.count})` : item.label;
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
                    aria-label={name}
                    aria-pressed={isActive}
                    onClick={() => onSelect(item.id)}
                  >
                    {item.icon}
                    {Boolean(item.count) && <span className="dd-ws-activity-count">{item.count! > 999 ? '999+' : item.count}</span>}
                  </Button>
                }
              />
              <Tooltip.Portal>
                <Tooltip.Positioner side="right">
                  <Tooltip.Popup>{name}</Tooltip.Popup>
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
