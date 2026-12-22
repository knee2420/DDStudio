import { Meter as BaseMeter } from '@base-ui/react/meter';
import { mergeClassName } from '../../../shared/cn';
import './meter.css';

function Root({ className, ...props }: BaseMeter.Root.Props) {
  return <BaseMeter.Root className={mergeClassName('dd-meter', className)} {...props} />;
}

function Label({ className, ...props }: BaseMeter.Label.Props) {
  return <BaseMeter.Label className={mergeClassName('dd-meter-label', className)} {...props} />;
}

function Value({ className, ...props }: BaseMeter.Value.Props) {
  return <BaseMeter.Value className={mergeClassName('dd-meter-value', className)} {...props} />;
}

function Track({ className, ...props }: BaseMeter.Track.Props) {
  return <BaseMeter.Track className={mergeClassName('dd-meter-track', className)} {...props} />;
}

function Indicator({ className, ...props }: BaseMeter.Indicator.Props) {
  return <BaseMeter.Indicator className={mergeClassName('dd-meter-indicator', className)} {...props} />;
}

export const Meter = Object.assign(Root, {
  Root,
  Label,
  Value,
  Track,
  Indicator,
});
