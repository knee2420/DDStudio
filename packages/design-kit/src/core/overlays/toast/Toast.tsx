import { Toast as BaseToast } from '@base-ui/react/toast';
import { X } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './toast.css';

function Viewport({ className, ...props }: BaseToast.Viewport.Props) {
  return <BaseToast.Viewport className={mergeClassName('dd-toast-viewport', className)} {...props} />;
}

function Root({ className, ...props }: BaseToast.Root.Props) {
  return <BaseToast.Root className={mergeClassName('dd-toast-root', className)} {...props} />;
}

function Title({ className, ...props }: BaseToast.Title.Props) {
  return <BaseToast.Title className={mergeClassName('dd-toast-title', className)} {...props} />;
}

function Description({ className, ...props }: BaseToast.Description.Props) {
  return <BaseToast.Description className={mergeClassName('dd-toast-description', className)} {...props} />;
}

function Close({ className, children, ...props }: BaseToast.Close.Props) {
  return (
    <BaseToast.Close className={mergeClassName('dd-toast-close', className)} {...props}>
      {children ?? <X size={14} />}
    </BaseToast.Close>
  );
}

export function ToastList() {
  const { toasts } = BaseToast.useToastManager();
  return (
    <>
      {toasts.map((toast) => (
        <Root key={toast.id} toast={toast}>
          <BaseToast.Content>
            {toast.title && <Title>{toast.title}</Title>}
            {toast.description && <Description>{toast.description}</Description>}
          </BaseToast.Content>
          <Close aria-label="닫기" />
        </Root>
      ))}
    </>
  );
}

export const Toast = {
  Provider: BaseToast.Provider,
  Portal: BaseToast.Portal,
  Viewport,
  Root,
  Content: BaseToast.Content,
  Title,
  Description,
  Action: BaseToast.Action,
  Close,
  List: ToastList,
  useToastManager: BaseToast.useToastManager,
  createToastManager: BaseToast.createToastManager,
};
