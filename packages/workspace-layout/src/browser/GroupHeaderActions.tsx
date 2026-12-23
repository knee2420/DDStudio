import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { Tooltip } from 'design-kit/core/overlays/tooltip';
import type { IDockviewHeaderActionsProps } from 'dockview-react';
import { Columns2, ExternalLink, Maximize2, MoreHorizontal, PictureInPicture2, Rows2 } from 'lucide-react';

export interface GroupActionCallbacks {
  onSplitRight?: (groupId: string) => void;
  onSplitDown?: (groupId: string) => void;
  onFloatGroup?: (groupId: string) => void;
  onPopoutGroup?: (groupId: string) => void;
}

export function createGroupHeaderActions(callbacks: GroupActionCallbacks = {}) {
  return function GroupHeaderActions(props: IDockviewHeaderActionsProps) {
    const active = props.activePanel;
    const isMaximized = props.containerApi.hasMaximizedGroup();

    const toggleMaximize = () => {
      if (!active) return;
      if (isMaximized) {
        props.containerApi.exitMaximizedGroup();
      } else {
        props.containerApi.maximizeGroup(active);
      }
    };

    return (
      <div className="dd-ws-header-actions">
        <Tooltip.Root>
          <Tooltip.Trigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="오른쪽으로 분할"
                onClick={() => callbacks.onSplitRight?.(props.group.id)}
              >
                <Columns2 size={14} />
              </Button>
            }
          />
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>오른쪽으로 분할 (Ctrl+\)</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>

        <Menu.Root>
          <Menu.Trigger
            render={
              <Button variant="ghost" size="icon" aria-label="그룹 작업 메뉴">
                <MoreHorizontal size={14} />
              </Button>
            }
          />
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Item onClick={() => callbacks.onSplitDown?.(props.group.id)}>
                  <Rows2 size={13} /> 아래로 분할
                </Menu.Item>
                <Menu.Item onClick={toggleMaximize}>
                  <Maximize2 size={13} /> {isMaximized ? '원래 크기로' : '그룹 최대화'}
                </Menu.Item>
                <Menu.Separator />
                {callbacks.onFloatGroup && (
                  <Menu.Item onClick={() => callbacks.onFloatGroup?.(props.group.id)}>
                    <PictureInPicture2 size={13} /> 플로팅 창으로
                  </Menu.Item>
                )}
                {callbacks.onPopoutGroup && (
                  <Menu.Item onClick={() => callbacks.onPopoutGroup?.(props.group.id)}>
                    <ExternalLink size={13} /> 새 창(Popout)으로 분리
                  </Menu.Item>
                )}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    );
  };
}
