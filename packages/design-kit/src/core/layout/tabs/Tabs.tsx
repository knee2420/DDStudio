import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import './tabs.css';

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  trailing?: ReactNode;
  className?: string;
  onValueChange?: (value: string) => void;
}

export function Tabs({
  items,
  value,
  defaultValue,
  trailing,
  className,
  onValueChange,
}: TabsProps) {
  return (
    <BaseTabs.Root
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      className={className ? `dk-tabs ${className}` : 'dk-tabs'}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange?.(next);
      }}
    >
      <BaseTabs.List className="dk-tabs-list">
        {items.map((item) => (
          <BaseTabs.Tab
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className="dk-tabs-tab"
          >
            {item.label}
          </BaseTabs.Tab>
        ))}
        {trailing && <div className="dk-tabs-trailing">{trailing}</div>}
      </BaseTabs.List>
      {items.map((item) => (
        <BaseTabs.Panel key={item.value} value={item.value} className="dk-tabs-panel">
          {item.content}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  );
}
