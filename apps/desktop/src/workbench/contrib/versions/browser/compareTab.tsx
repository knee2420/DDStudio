import './versions.css';
import { Spinner } from 'design-kit/core/display/spinner';
import type { FileOperation, ReviewSession } from 'version-control';
import { ReviewView } from 'version-control/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { diffViews } from '../../../../editor/browser/diffViews';
import { createDocumentCompare } from '../../../../editor/common/documentCompare';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../editor/common/markdownEngine';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle, INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { ThemeSetting } from '../../../browser/actions/layoutActions';
import { TabMessage } from '../../../browser/parts/editor/tabMessage';
import { IEditorHost } from '../../../services/editor/browser/editorHostIdentifier';
import { IFileService } from '../../../services/files/common/fileService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IDocumentVersionsService } from '../../documentVersions/common/documentVersions';
import { IVersionsService, LOST, type VersionedFile } from '../common/versions';

const engine = createDocumentCompare();

interface Sides {
  before: VersionedFile[];
  after: VersionedFile[];
}
const text = (value: unknown) => (typeof value === 'string' ? value : null);

/** 두 모습을 견주는 탭. 커밋끼리, 문서의 버전끼리, 또는 지금과. 지금과 견줄 때만 고른 곳을 되돌릴 수 있다 */
export function CompareTab({ params }: { params: Readonly<Record<string, unknown>> }) {
  const versions = useService(IVersionsService);
  const documents = useService(IDocumentVersionsService);
  const texts = useService(ITextFileService);
  const files = useService(IFileService);
  const host = useService(IEditorHost);
  const notifications = useService(INotificationService);
  const dialogs = useService(IDialogService);
  const theme = useObservable(useService(ISettingsService).observe(ThemeSetting));
  const from = String(params['from']);
  const to = text(params['to']);
  const document = text(params['document']);
  const uri = text(params['uri']);
  const oldUri = text(params['oldUri']);
  const [state, setState] = useState<{ session: ReviewSession | null; error: unknown }>({ session: null, error: null });

  const read = useCallback(async (): Promise<Sides> => {
    if (document === null) return versions.compare(from, to, uri === null ? null : oldUri === null ? [uri] : [uri, oldUri]);
    const now = async () => {
      const reference = await texts.acquire(document);
      try {
        return reference.model.fileText;
      } finally {
        reference.dispose();
      }
    };
    const [before, after] = await Promise.all([documents.read(document, from), to === null ? now() : documents.read(document, to)]);
    return { before: [{ path: document, content: before }], after: [{ path: document, content: after }] };
  }, [versions, documents, texts, from, to, document, uri, oldUri]);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = (latest.current += 1);
    try {
      const { before, after } = await read();
      if ([...before, ...after].some(({ path }) => isMarkdown(path))) await ensureMarkdownEngine();
      if (mine === latest.current) setState({ session: engine.review(before, after), error: null });
    } catch (error) {
      if (mine === latest.current) setState({ session: null, error });
    }
  }, [read]);

  useEffect(() => {
    void load();
    return () => void (latest.current += 1);
  }, [load]);

  // 지금과 견주는 동안 그 문서가 바뀌면 다시 견준다
  const watched = to === null ? (document ?? uri) : null;
  useEffect(() => {
    if (watched === null) return;
    const watching = files.onDidChange((changes) => changes.some((change) => change.uri === watched) && void load());
    return () => watching.dispose();
  }, [files, watched, load]);

  useEffect(() => {
    if (document === null) return;
    const watching = documents.onDidChange((changed) => (changed === null || changed === document) && void load());
    return () => watching.dispose();
  }, [documents, document, load]);

  const applyOne = async (operation: FileOperation): Promise<void> => {
    if (operation.type === 'delete') return void (await files.trash([operation.path]));
    if (operation.type === 'move') await files.move(operation.from, operation.to);
    const path = operation.type === 'move' ? operation.to : operation.path;
    const { content, expected } = operation;
    if (typeof content !== 'string') await versions.restore(from, [path]);
    else if (expected === null) await files.write(path, content, null);
    else if (typeof expected === 'string' && content !== expected) await documents.replace(path, expected, content);
  };

  const apply = async (operations: FileOperation[]) => {
    if (!(await dialogs.confirm({ title: '고른 곳을 되돌릴까요?', detail: LOST, confirm: '되돌리기' }))) return;
    try {
      for (const operation of operations) await applyOne(operation);
      notifications.info('되돌렸습니다');
    } catch (error) {
      notifications.error(error, '되돌리지 못했습니다');
    }
    await load();
  };

  const views = useMemo(() => diffViews(host), [host]);

  if (state.error) {
    return <TabMessage title={errorTitle(state.error)} detail={document ?? uri ?? ''} action={{ label: '다시 견주기', run: () => void load() }} />;
  }
  if (!state.session) return <div className="app-empty"><Spinner label="견주는 중" /></div>;
  if (state.session.getState().files.length === 0) return <TabMessage title="달라진 것이 없습니다" />;

  return (
    <div className="app-compare">
      <ReviewView session={state.session} mode="revert" views={views} readOnly={to !== null} theme={theme === 'dark' ? 'dark' : 'light'} onApply={(operations) => void apply(operations)} />
    </div>
  );
}
