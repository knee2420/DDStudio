import { Popover as BasePopover } from '@base-ui/react/popover';
import { mergeClassName } from '../../../shared/cn';
import './popover.css';

function Positioner({ sideOffset = 8, collisionPadding = 8, className, ...props }: BasePopover.Positioner.Props) {
  return (
    <BasePopover.Positioner
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={mergeClassName('dd-popover-positioner', className)}
      {...props}
    />
  );
}

function Popup({ className, ...props }: BasePopover.Popup.Props) {
  return <BasePopover.Popup className={mergeClassName('dd-popover-popup', className)} {...props} />;
}

function Title({ className, ...props }: BasePopover.Title.Props) {
  return <BasePopover.Title className={mergeClassName('dd-popover-title', className)} {...props} />;
}

function Description({ className, ...props }: BasePopover.Description.Props) {
  return <BasePopover.Description className={mergeClassName('dd-popover-description', className)} {...props} />;
}

function Arrow({ className, ...props }: BasePopover.Arrow.Props) {
  return <BasePopover.Arrow className={mergeClassName('dd-popover-arrow', className)} {...props} />;
}

export const Popover = Object.assign(BasePopover.Root, {
  Root: BasePopover.Root,
  Trigger: BasePopover.Trigger,
  Portal: BasePopover.Portal,
  Positioner,
  Popup,
  Backdrop: BasePopover.Backdrop,
  Viewport: BasePopover.Viewport,
  Title,
  Description,
  Close: BasePopover.Close,
  Arrow,
  Handle: BasePopover.Handle,
  createHandle: BasePopover.createHandle,
});
