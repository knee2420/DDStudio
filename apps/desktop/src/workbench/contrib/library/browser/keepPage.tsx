import { Button } from 'design-kit/core/inputs/button';
import { AppError } from '../../../../platform/ipc/common/appError';
import { BlockedError } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { Icon } from '../../../browser/icons';
import type { ShownPage } from '../../../common/webActions';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ILibraryService, nameOf } from '../common/library';

/** 보고 있는 웹 페이지를, 마지막에 쓰던 문서의 서재에 */
export function KeepPage({ page: { url, title } }: { page: ShownPage }) {
  const editors = useService(IEditorService);
  const library = useService(ILibraryService);
  const notifications = useService(INotificationService);
  const keep = async () => {
    try {
      const uri = editors.recent.get().find((each) => isMarkdown(each) || isOutline(each));
      if (!uri) throw new AppError('invalid', '담을 문서를 먼저 여세요');
      await library.add(uri, { kind: 'web', title, url });
      notifications.info(`「${nameOf(uri)}」의 서재에 담았습니다`);
    } catch (error) {
      if (!(error instanceof BlockedError)) notifications.error(error, '서재에 담지 못했습니다');
    }
  };
  return <Button size="icon" variant="ghost" aria-label="서재에 담기" title="서재에 담기" onClick={() => void keep()}><Icon name="library" size={14} /></Button>;
}
