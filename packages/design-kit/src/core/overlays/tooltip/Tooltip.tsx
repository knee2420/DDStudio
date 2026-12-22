import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { mergeClassName } from '../../../shared/cn';
import './tooltip.css';

function Positioner({ sideOffset = 6, className, ...props }: BaseTooltip.Positioner.Props) {
  return <BaseTooltip.Positioner sideOffset={sideOffset} className={mergeClassName('dd-tooltip-positioner', className)} {...props} />;
}

function Popup({ className, ...props }: BaseTooltip.Popup.Props) {
  return <BaseTooltip.Popup className={mergeClassName('dd-tooltip-popup', className)} {...props} />;
}

export const Tooltip = Object.assign(BaseTooltip.Root, {
  Provider: BaseTooltip.Provider,
  Root: BaseTooltip.Root,
  Trigger: BaseTooltip.Trigger,
  Portal: BaseTooltip.Portal,
  Positioner,
  Popup,
  Arrow: BaseTooltip.Arrow,
  Viewport: BaseTooltip.Viewport,
  Handle: BaseTooltip.Handle,
  createHandle: BaseTooltip.createHandle,
});
