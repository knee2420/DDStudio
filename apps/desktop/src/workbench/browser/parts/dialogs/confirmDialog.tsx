import { Button } from 'design-kit/core/inputs/button';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { useRef } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { IDialogService, type Question } from '../../../../platform/dialogs/common/dialogs';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';

/** 하기 전에 묻는 창 */
export function ConfirmDialog() {
  const dialogs = useService(IDialogService);
  const question = useObservable(dialogs.asking);
  // 닫히는 동안에도 글이 남아 있어야 한다
  const last = useRef<Question | null>(null);
  if (question) last.current = question;
  return (
    <AlertDialog.Root open={question !== null} onOpenChange={(open) => !open && dialogs.answer(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>{last.current?.title}</AlertDialog.Title>
            <AlertDialog.Description>{last.current?.detail}</AlertDialog.Description>
            <AlertDialog.Footer>
              <AlertDialog.Close render={<Button variant="ghost" />}>취소</AlertDialog.Close>
              <Button variant="primary" onClick={() => dialogs.answer(true)}>{last.current?.confirm}</Button>
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
