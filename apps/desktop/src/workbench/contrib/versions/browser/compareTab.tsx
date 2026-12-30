import { Spinner } from 'design-kit/core/display/spinner';
import type { FileOperation, ReviewSession } from 'version-control';
import { ReviewView } from 'version-control/react';
import { useCallback, useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { createDocumentCompare } from '../../../../editor/common/documentCompare';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../editor/common/markdownEngine';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle, INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ThemeSetting } from '../../../browser/actions/layoutActions';
import { TabMessage } from '../../../browser/parts/editor/tabMessage';
import { IFileService } from '../../../services/files/common/fileService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IVersionsService } from '../common/versions';

const engine = createDocumentCompare();

/** 두 버전을 견주는 탭. 지금과 견주면 고른 곳만 되돌릴 수도 있다 */
export function CompareTab({ params }: { params: Readonly<Record<string, unknown>> }) {
  const service = useService(IVersionsService);
  const texts = useService(ITextFileService);
  const files = useService(IFileService);
  const notifications = useService(INotificationService);
  const theme = useObservable(useService(ISettingsService).observe(ThemeSetting));
  const from = String(params['from']);
  const to = typeof params['to'] === 'string' ? params['to'] : null;
  const uri = typeof params['uri'] === 'string' ? params['uri'] : null;
  const [state, setState] = useState<{ session: ReviewSession | null; error: unknown }>({ session: null, error: null });
  const load = useCallback(async () => {
    try {
      const { before, after } = await service.compare(from, to, uri);
      if ([...before, ...after].some(({ path }) => isMarkdown(path))) await ensureMarkdownEngine();
      setState(({ session }) => ({ session: engine.review(before, after, { previous: session?.getState() }), error: null }));
    } catch (error) {
      setState({ session: null, error });
    }
  }, [service, from, to, uri]);
  useEffect(() => void load(), [load]);

  const apply = async (operations: FileOperation[]) => {
    try {
      for (const operation of operations) await applyOne(operation);
      await load();
    } catch (error) {
      notifications.error(error);
    }
  };
  /** 열린 문서와 어긋나지 않게, 글은 문서의 길로 고친다 */
  const applyOne = async (operation: FileOperation) => {
    if (operation.type === 'delete') return files.trash([operation.path]);
    if (operation.type === 'move') await files.move(operation.from, operation.to);
    const path = operation.type === 'move' ? operation.to : operation.path;
    if (typeof operation.content !== 'string') return void (await service.restore(from, [path]));
    if (operation.expected === null) return void (await files.write(path, operation.content, null));
    if (operation.content === operation.expected) return;
    const reference = await texts.acquire(path);
    try {
      reference.model.setText(operation.content, { origin: 'review' });
      await texts.save(path);
    } finally {
      reference.dispose();
    }
  };

  if (state.error) return <TabMessage title={errorTitle(state.error)} detail={uri ?? ''} action={{ label: '다시 견주기', run: () => void load() }} />;
  if (!state.session) return <div className="app-empty"><Spinner label="견주는 중" /></div>;
  if (state.session.getState().files.length === 0) return <TabMessage title="달라진 것이 없습니다" />;
  return (
    <div className="app-compare">
      <ReviewView session={state.session} readOnly={to !== null} theme={theme === 'dark' ? 'dark' : 'light'} onApply={(operations) => void apply(operations)} />
    </div>
  );
}
