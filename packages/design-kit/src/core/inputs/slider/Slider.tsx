import { Slider as BaseSlider } from '@base-ui/react/slider';
import { mergeClassName } from '../../../shared/cn';
import './slider.css';

function Root({ className, ...props }: BaseSlider.Root.Props) {
  return <BaseSlider.Root className={mergeClassName('dd-slider', className)} {...props} />;
}

function Label({ className, ...props }: BaseSlider.Label.Props) {
  return <BaseSlider.Label className={mergeClassName('dd-slider-label', className)} {...props} />;
}

function Value({ className, ...props }: BaseSlider.Value.Props) {
  return <BaseSlider.Value className={mergeClassName('dd-slider-value', className)} {...props} />;
}

function Control({ className, ...props }: BaseSlider.Control.Props) {
  return <BaseSlider.Control className={mergeClassName('dd-slider-control', className)} {...props} />;
}

function Track({ className, ...props }: BaseSlider.Track.Props) {
  return <BaseSlider.Track className={mergeClassName('dd-slider-track', className)} {...props} />;
}

function Indicator({ className, ...props }: BaseSlider.Indicator.Props) {
  return <BaseSlider.Indicator className={mergeClassName('dd-slider-indicator', className)} {...props} />;
}

function Thumb({ className, ...props }: BaseSlider.Thumb.Props) {
  return <BaseSlider.Thumb className={mergeClassName('dd-slider-thumb', className)} {...props} />;
}

export const Slider = Object.assign(Root, {
  Root,
  Label,
  Value,
  Control,
  Track,
  Indicator,
  Thumb,
});
