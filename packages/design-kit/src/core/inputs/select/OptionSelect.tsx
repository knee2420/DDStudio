import { Select } from './Select';

export interface SelectOption<Value extends string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export interface OptionSelectProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onChange: (next: Value) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  title?: string;
  className?: string;
}

/** 정해진 것 가운데 하나를 고른다. 묶음이나 찾기가 필요하면 Select의 조각을 직접 짠다 */
export function OptionSelect<Value extends string>({ label, value, options, onChange, size = 'sm', disabled, title, className }: OptionSelectProps<Value>) {
  return (
    <Select value={value} items={options} disabled={disabled} onValueChange={(next) => next !== null && onChange(next as Value)}>
      <Select.Trigger size={size} aria-label={label} title={title} className={className}>
        <Select.Value />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner>
          <Select.Popup>
            <Select.List>
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select>
  );
}
