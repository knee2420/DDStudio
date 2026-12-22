import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import type { ReactNode } from 'react';
import './checkbox.css';

export interface CheckboxProps {
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  label?: ReactNode;
  ariaLabel?: string;
  className?: string;
  onCheckedChange?: (checked: boolean) => void;
}

export function Checkbox({
  checked,
  defaultChecked,
  disabled,
  readOnly,
  label,
  ariaLabel,
  className,
  onCheckedChange,
}: CheckboxProps) {
  const box = (
    <BaseCheckbox.Root
      checked={checked}
      defaultChecked={defaultChecked}
      disabled={disabled}
      readOnly={readOnly}
      aria-label={ariaLabel}
      className={label ? 'dk-checkbox' : className ? `dk-checkbox ${className}` : 'dk-checkbox'}
      onCheckedChange={(next) => onCheckedChange?.(next)}
    >
      <BaseCheckbox.Indicator className="dk-checkbox-indicator">
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M2.5 6.2L5 8.7L9.5 3.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );

  if (!label) return box;

  return (
    <label
      data-disabled={disabled || undefined}
      className={className ? `dk-checkbox-label ${className}` : 'dk-checkbox-label'}
    >
      {box}
      <span>{label}</span>
    </label>
  );
}
