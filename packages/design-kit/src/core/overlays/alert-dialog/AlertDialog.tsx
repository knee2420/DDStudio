import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog';
import type { HTMLAttributes } from 'react';
import { cn, mergeClassName } from '../../../shared/cn';
import './alert-dialog.css';

function Backdrop({ className, ...props }: BaseAlertDialog.Backdrop.Props) {
  return <BaseAlertDialog.Backdrop className={mergeClassName('dd-alert-dialog-backdrop', className)} {...props} />;
}

function Viewport({ className, ...props }: BaseAlertDialog.Viewport.Props) {
  return <BaseAlertDialog.Viewport className={mergeClassName('dd-alert-dialog-viewport', className)} {...props} />;
}

function Popup({ className, ...props }: BaseAlertDialog.Popup.Props) {
  return <BaseAlertDialog.Popup className={mergeClassName('dd-alert-dialog-popup', className)} {...props} />;
}

function Title({ className, ...props }: BaseAlertDialog.Title.Props) {
  return <BaseAlertDialog.Title className={mergeClassName('dd-alert-dialog-title', className)} {...props} />;
}

function Description({ className, ...props }: BaseAlertDialog.Description.Props) {
  return <BaseAlertDialog.Description className={mergeClassName('dd-alert-dialog-description', className)} {...props} />;
}

function Footer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('dd-alert-dialog-footer', className)} {...props} />;
}

export const AlertDialog = Object.assign(BaseAlertDialog.Root, {
  Root: BaseAlertDialog.Root,
  Trigger: BaseAlertDialog.Trigger,
  Portal: BaseAlertDialog.Portal,
  Backdrop,
  Viewport,
  Popup,
  Title,
  Description,
  Close: BaseAlertDialog.Close,
  Footer,
  Handle: BaseAlertDialog.Handle,
  createHandle: BaseAlertDialog.createHandle,
});
