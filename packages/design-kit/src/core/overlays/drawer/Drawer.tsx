import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import { mergeClassName } from '../../../shared/cn';
import './drawer.css';

function Backdrop({ className, ...props }: BaseDrawer.Backdrop.Props) {
  return <BaseDrawer.Backdrop className={mergeClassName('dd-drawer-backdrop', className)} {...props} />;
}

function Viewport({ className, ...props }: BaseDrawer.Viewport.Props) {
  return <BaseDrawer.Viewport className={mergeClassName('dd-drawer-viewport', className)} {...props} />;
}

function Popup({ className, ...props }: BaseDrawer.Popup.Props) {
  return <BaseDrawer.Popup className={mergeClassName('dd-drawer-popup', className)} {...props} />;
}

function Title({ className, ...props }: BaseDrawer.Title.Props) {
  return <BaseDrawer.Title className={mergeClassName('dd-drawer-title', className)} {...props} />;
}

function Description({ className, ...props }: BaseDrawer.Description.Props) {
  return <BaseDrawer.Description className={mergeClassName('dd-drawer-description', className)} {...props} />;
}

export const Drawer = Object.assign(BaseDrawer.Root, {
  Provider: BaseDrawer.Provider,
  Root: BaseDrawer.Root,
  Trigger: BaseDrawer.Trigger,
  Portal: BaseDrawer.Portal,
  Backdrop,
  Viewport,
  Popup,
  Content: BaseDrawer.Content,
  Title,
  Description,
  Close: BaseDrawer.Close,
  Handle: BaseDrawer.Handle,
  createHandle: BaseDrawer.createHandle,
});
