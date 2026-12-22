import { Autocomplete as BaseAutocomplete } from '@base-ui/react/autocomplete';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Search } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { cn } from '../../../shared/cn';
import './command-palette.css';

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  keywords?: string[];
  icon?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  items: CommandItem[];
  placeholder?: string;
  emptyText?: string;
  enableGlobalShortcut?: boolean;
  className?: string;
}

export function CommandPalette({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  items,
  placeholder = '명령 또는 작업 검색...',
  emptyText = '일치하는 명령이 없습니다.',
  enableGlobalShortcut = false,
  className,
}: CommandPaletteProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!enableGlobalShortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableGlobalShortcut, open]);

  return (
    <BaseDialog.Root open={open} onOpenChange={setOpen}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="dd-cmdk-backdrop" />
        <BaseDialog.Viewport className="dd-cmdk-viewport">
          <BaseDialog.Popup aria-label="명령 팔레트" className={cn('dd-cmdk-popup', className)}>
            <BaseAutocomplete.Root
              items={items}
              inline
              open
              autoHighlight
              itemToStringValue={(item) => `${item.label} ${item.keywords?.join(' ') ?? ''}`}
            >
              <div className="dd-cmdk-search-row">
                <Search size={16} className="dd-cmdk-search-icon" />
                <BaseAutocomplete.Input autoFocus placeholder={placeholder} className="dd-cmdk-input" />
              </div>
              <BaseAutocomplete.List className="dd-cmdk-list">
                {(item: CommandItem) => (
                  <BaseAutocomplete.Item
                    key={item.id}
                    value={item}
                    disabled={item.disabled}
                    className="dd-cmdk-item"
                    onClick={() => {
                      if (item.disabled) return;
                      item.onSelect();
                      setOpen(false);
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {item.shortcut && <span className="dd-cmdk-shortcut">{item.shortcut}</span>}
                  </BaseAutocomplete.Item>
                )}
              </BaseAutocomplete.List>
              <BaseAutocomplete.Empty className="dd-cmdk-empty">{emptyText}</BaseAutocomplete.Empty>
            </BaseAutocomplete.Root>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
