import { Toast } from 'design-kit/core/overlays/toast';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';

function Items() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast}>
      <Toast.Content>
        <Toast.Title>{toast.title}</Toast.Title>
        {toast.description && <Toast.Description>{toast.description}</Toast.Description>}
        {/* actionProps는 Toast.Action이 스스로 읽는다. 또 넘기면 두 번 눌린다 */}
        {toast.actionProps && <Toast.Action className="app-toast-action" />}
      </Toast.Content>
      <Toast.Close aria-label="닫기" />
    </Toast.Root>
  ));
}

/** 알림. 서비스가 알린 것을 구석에 잠깐 띄운다 */
export function Notifications({ children }: { children: ReactNode }) {
  const service = useService(INotificationService);
  const manager = useMemo(() => Toast.createToastManager(), []);
  useEffect(() => {
    const subscription = service.onDidNotify(({ level, title, detail, action }) => {
      const id = manager.add({
        type: level,
        title,
        description: detail,
        priority: level === 'error' ? 'high' : 'low',
        timeout: level === 'error' || action ? 10_000 : 4000,
        actionProps: action && {
          children: action.label,
          onClick: () => {
            manager.close(id);
            action.run();
          },
        },
      });
    });
    return () => subscription.dispose();
  }, [service, manager]);
  return (
    <Toast.Provider toastManager={manager}>
      {children}
      <Toast.Portal>
        <Toast.Viewport>
          <Items />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
