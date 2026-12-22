import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import type { HTMLAttributes } from 'react';
import { cn, mergeClassName } from '../../../shared/cn';
import './dialog.css';

function Backdrop({ className, ...props }: BaseDialog.Backdrop.Props) {
  return <BaseDialog.Backdrop className={mergeClassName('dd-dialog-backdrop', className)} {...props} />;
}

function Viewport({ className, ...props }: BaseDialog.Viewport.Props) {
  return <BaseDialog.Viewport className={mergeClassName('dd-dialog-viewport', className)} {...props} />;
}

function Popup({ className, ...props }: BaseDialog.Popup.Props) {
  return <BaseDialog.Popup className={mergeClassName('dd-dialog-popup', className)} {...props} />;
}

function Title({ className, ...props }: BaseDialog.Title.Props) {
  return <BaseDialog.Title className={mergeClassName('dd-dialog-title', className)} {...props} />;
}

function Description({ className, ...props }: BaseDialog.Description.Props) {
  return <BaseDialog.Description className={mergeClassName('dd-dialog-description', className)} {...props} />;
}

function Footer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('dd-dialog-footer', className)} {...props} />;
}

export const Dialog = Object.assign(BaseDialog.Root, {
  Root: BaseDialog.Root,
  Trigger: BaseDialog.Trigger,
  Portal: BaseDialog.Portal,
  Backdrop,
  Viewport,
  Popup,
  Title,
  Description,
  Close: BaseDialog.Close,
  Footer,
  Handle: BaseDialog.Handle,
  createHandle: BaseDialog.createHandle,
});
