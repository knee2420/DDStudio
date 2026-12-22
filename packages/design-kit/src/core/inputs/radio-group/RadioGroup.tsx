import { Radio as BaseRadio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import { mergeClassName } from '../../../shared/cn';
import './radio-group.css';

export type RadioGroupProps = BaseRadioGroup.Props;
export type RadioProps = BaseRadio.Root.Props;

export function RadioGroup({ className, ...props }: RadioGroupProps) {
  return <BaseRadioGroup className={mergeClassName('dd-radio-group', className)} {...props} />;
}

export function Radio({ className, ...props }: RadioProps) {
  return (
    <BaseRadio.Root className={mergeClassName('dd-radio', className)} {...props}>
      <BaseRadio.Indicator className="dd-radio-indicator" />
    </BaseRadio.Root>
  );
}
