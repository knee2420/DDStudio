import { ContextMenu } from 'design-kit/core/overlays/context-menu';
import { useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';

export type MenuEntry = 'separator' | MenuAction | { label: string; choices: { label: string; checked: boolean; run: () => void }[] };

interface MenuAction {
  label: string;
  run: () => void;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  /** 글 쓰는 칸을 여는 일은 메뉴가 닫히며 초점을 되돌린 뒤에 한다 */
  later?: boolean;
}

interface SequenceMenuProps {
  className: string;
  /** 메뉴가 닫히면 초점을 받을 곳 */
  focus: RefObject<HTMLElement | null>;
  /** 누른 곳에 맞는 항목. null이면 브라우저의 메뉴를 그대로 둔다 */
  entries: (event: MouseEvent) => MenuEntry[] | null;
  children: ReactNode;
}

export function SequenceMenu({ className, focus, entries, children }: SequenceMenuProps) {
  const [shown, setShown] = useState<MenuEntry[]>([]);
  const waiting = useRef<(() => void) | null>(null);
  const open = (event: MouseEvent) => {
    const next = entries(event);
    if (next) setShown(next);
    else event.stopPropagation();
  };
  return (
    <ContextMenu.Root
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) return;
        const run = waiting.current;
        waiting.current = null;
        if (run) setTimeout(run);
      }}
    >
      <ContextMenu.Trigger className={className} onContextMenuCapture={open}>
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner>
          <ContextMenu.Popup finalFocus={focus}>
            {shown.map((entry, index) =>
              entry === 'separator' ? (
                <ContextMenu.Separator key={index} />
              ) : 'choices' in entry ? (
                <ContextMenu.SubmenuRoot key={entry.label}>
                  <ContextMenu.SubmenuTrigger>{entry.label}</ContextMenu.SubmenuTrigger>
                  <ContextMenu.Portal>
                    <ContextMenu.Positioner>
                      <ContextMenu.Popup>
                        {entry.choices.map((choice) => (
                          <ContextMenu.CheckboxItem key={choice.label} checked={choice.checked} closeOnClick onClick={choice.run}>
                            {choice.label}
                          </ContextMenu.CheckboxItem>
                        ))}
                      </ContextMenu.Popup>
                    </ContextMenu.Positioner>
                  </ContextMenu.Portal>
                </ContextMenu.SubmenuRoot>
              ) : (
                <ContextMenu.Item
                  key={entry.label}
                  variant={entry.danger ? 'danger' : 'default'}
                  disabled={entry.disabled}
                  onClick={() => (entry.later ? (waiting.current = entry.run) : entry.run())}
                >
                  {entry.label}
                  {entry.shortcut && <span className="dd-context-menu-shortcut">{entry.shortcut}</span>}
                </ContextMenu.Item>
              ),
            )}
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
