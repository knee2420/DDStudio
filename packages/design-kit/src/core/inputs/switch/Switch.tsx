import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { mergeClassName } from '../../../shared/cn';
import './switch.css';

export type SwitchProps = BaseSwitch.Root.Props;

export function Switch({ className, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root className={mergeClassName('dd-switch', className)} {...props}>
      <BaseSwitch.Thumb className="dd-switch-thumb" />
    </BaseSwitch.Root>
  );
}
