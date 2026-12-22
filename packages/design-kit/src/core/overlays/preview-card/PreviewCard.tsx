import { PreviewCard as BasePreviewCard } from '@base-ui/react/preview-card';
import { mergeClassName } from '../../../shared/cn';
import './preview-card.css';

function Positioner({ sideOffset = 8, className, ...props }: BasePreviewCard.Positioner.Props) {
  return (
    <BasePreviewCard.Positioner
      sideOffset={sideOffset}
      className={mergeClassName('dd-preview-card-positioner', className)}
      {...props}
    />
  );
}

function Popup({ className, ...props }: BasePreviewCard.Popup.Props) {
  return <BasePreviewCard.Popup className={mergeClassName('dd-preview-card-popup', className)} {...props} />;
}

export const PreviewCard = Object.assign(BasePreviewCard.Root, {
  Root: BasePreviewCard.Root,
  Trigger: BasePreviewCard.Trigger,
  Portal: BasePreviewCard.Portal,
  Positioner,
  Popup,
  Backdrop: BasePreviewCard.Backdrop,
  Arrow: BasePreviewCard.Arrow,
  Viewport: BasePreviewCard.Viewport,
  Handle: BasePreviewCard.Handle,
  createHandle: BasePreviewCard.createHandle,
});
