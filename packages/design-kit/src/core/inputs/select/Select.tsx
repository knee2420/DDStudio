import { Select as BaseSelect } from '@base-ui/react/select';
import './select.css';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type SelectVariant = 'ghost' | 'subtle';
export type SelectSize = 'sm' | 'md';

export interface SelectProps {
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  variant?: SelectVariant;
  size?: SelectSize;
  className?: string;
  onValueChange?: (value: string) => void;
}

export function Select({
  options,
  value,
  defaultValue,
  placeholder = '선택',
  ariaLabel,
  disabled,
  searchable = false,
  searchPlaceholder = '검색...',
  emptyLabel = '결과가 없습니다',
  variant = 'ghost',
  size = 'md',
  className,
  onValueChange,
}: SelectProps) {
  const items = options.map((option) => ({ value: option.value, label: option.label }));

  const root = (
    <BaseSelect.Root
      items={items}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      modal={false}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange?.(next);
      }}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        data-variant={variant}
        data-size={size}
        className={className ? `dk-select-trigger ${className}` : 'dk-select-trigger'}
      >
        <BaseSelect.Value placeholder={placeholder} className="dk-select-value" />
        <BaseSelect.Icon className="dk-select-icon">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d="M3 4.5L6 7.5L9 4.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={4} alignItemWithTrigger={false} className="dk-select-positioner">
          <BaseSelect.Popup className="dk-select-popup">
            {searchable && (
              <BaseSelect.Input
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="dk-select-search"
              />
            )}
            <BaseSelect.List className="dk-select-list">
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  disabled={option.disabled}
                  className="dk-select-item"
                >
                  <span className="dk-select-check">
                    <BaseSelect.ItemIndicator>
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path
                          d="M2.5 6.2L5 8.7L9.5 3.5"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </BaseSelect.ItemIndicator>
                  </span>
                  <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
            {searchable && <BaseSelect.Empty className="dk-select-empty">{emptyLabel}</BaseSelect.Empty>}
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );

  if (searchable) {
    return <BaseSelect.FilterProvider autoHighlight>{root}</BaseSelect.FilterProvider>;
  }

  return root;
}
