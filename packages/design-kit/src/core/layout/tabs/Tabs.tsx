import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { mergeClassName } from '../../../shared/cn';
import './tabs.css';

function Root({ className, ...props }: BaseTabs.Root.Props) {
  return <BaseTabs.Root className={mergeClassName('dd-tabs', className)} {...props} />;
}

export type TabsListProps = BaseTabs.List.Props & {
  variant?: 'line' | 'pill' | 'plain';
  size?: 'sm' | 'md';
};

function List({ variant = 'line', size = 'md', className, ...props }: TabsListProps) {
  return <BaseTabs.List data-variant={variant} data-size={size} className={mergeClassName('dd-tabs-list', className)} {...props} />;
}

function Tab({ className, ...props }: BaseTabs.Tab.Props) {
  return <BaseTabs.Tab className={mergeClassName('dd-tabs-tab', className)} {...props} />;
}

function Indicator({ className, ...props }: BaseTabs.Indicator.Props) {
  return <BaseTabs.Indicator className={mergeClassName('dd-tabs-indicator', className)} {...props} />;
}

function Panel({ className, ...props }: BaseTabs.Panel.Props) {
  return <BaseTabs.Panel className={mergeClassName('dd-tabs-panel', className)} {...props} />;
}

export const Tabs = Object.assign(Root, {
  Root,
  List,
  Tab,
  Indicator,
  Panel,
});
