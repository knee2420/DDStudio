import { Progress as BaseProgress } from '@base-ui/react/progress';
import { mergeClassName } from '../../../shared/cn';
import './progress.css';

function Root({ className, ...props }: BaseProgress.Root.Props) {
  return <BaseProgress.Root className={mergeClassName('dd-progress', className)} {...props} />;
}

function Label({ className, ...props }: BaseProgress.Label.Props) {
  return <BaseProgress.Label className={mergeClassName('dd-progress-label', className)} {...props} />;
}

function Value({ className, ...props }: BaseProgress.Value.Props) {
  return <BaseProgress.Value className={mergeClassName('dd-progress-value', className)} {...props} />;
}

function Track({ className, ...props }: BaseProgress.Track.Props) {
  return <BaseProgress.Track className={mergeClassName('dd-progress-track', className)} {...props} />;
}

function Indicator({ className, ...props }: BaseProgress.Indicator.Props) {
  return <BaseProgress.Indicator className={mergeClassName('dd-progress-indicator', className)} {...props} />;
}

export const Progress = Object.assign(Root, {
  Root,
  Label,
  Value,
  Track,
  Indicator,
});
