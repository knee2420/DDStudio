import { Toggle as BaseToggle } from '@base-ui/react/toggle';
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group';
import { mergeClassName } from '../../../shared/cn';
import './toggle.css';

export type ToggleProps = BaseToggle.Props;
export type ToggleGroupProps = BaseToggleGroup.Props;

export function Toggle({ className, ...props }: ToggleProps) {
  return <BaseToggle className={mergeClassName('dd-toggle', className)} {...props} />;
}

export function ToggleGroup({ className, ...props }: ToggleGroupProps) {
  return <BaseToggleGroup className={mergeClassName('dd-toggle-group', className)} {...props} />;
}
