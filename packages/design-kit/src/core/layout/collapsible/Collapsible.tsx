import { Collapsible as BaseCollapsible } from '@base-ui/react/collapsible';
import { mergeClassName } from '../../../shared/cn';
import './collapsible.css';

function Root({ className, ...props }: BaseCollapsible.Root.Props) {
  return <BaseCollapsible.Root className={mergeClassName('dd-collapsible', className)} {...props} />;
}

function Trigger({ className, ...props }: BaseCollapsible.Trigger.Props) {
  return <BaseCollapsible.Trigger className={mergeClassName('dd-collapsible-trigger', className)} {...props} />;
}

function Panel({ className, ...props }: BaseCollapsible.Panel.Props) {
  return <BaseCollapsible.Panel className={mergeClassName('dd-collapsible-panel', className)} {...props} />;
}

export const Collapsible = Object.assign(Root, {
  Root,
  Trigger,
  Panel,
});
