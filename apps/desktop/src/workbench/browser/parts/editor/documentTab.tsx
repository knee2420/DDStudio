import './documentTab.css';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useState } from 'react';
import type { Uri } from 'contracts';
import { useObservable } from '../../../../base/browser/useObservable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { DocumentView } from '../../../../editor/browser/documentView';
import { editorRegistry, formatRegistry, isOutline } from '../../../../editor/common/editorRegistry';
import { useService, useServices } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle } from '../../../../platform/notification/common/notification';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { LineWidthSetting, OutlineFilesSetting, RawTextSetting } from '../../../common/documentLook';
import { ReadingSetting } from '../../../common/readingMode';
import { registerPanel } from '../../../common/views';
import { IEditorHost } from '../../../services/editor/browser/editorHost';
import { DOCUMENT_PANEL } from '../../../services/editor/browser/editorService';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ITextFileService, type ITextFileModel, type TextFileStatus } from '../../../services/textfile/common/textfiles';
import { DocumentSide, DocumentSideButton } from './documentSide';
import { SourceTab } from './sourceTab';
import { ReadingButton } from './readingButton';
import { TabHeader } from './tabHeader';
import { TabMessage } from './tabMessage';
import { useReveal } from './useReveal';

/** 문서 하나를 담은 탭. 형식에 맞는 것을 고른다 */
function DocumentTab({ tabId, params }: { tabId: string; params: Readonly<Record<string, unknown>> }) {
  const uri = (params['uri'] as Uri | undefined) ?? null;
  const sourceId = (params['sourceId'] as string | undefined) ?? null;
  if (uri !== null && editorRegistry.forUri(uri)) return <TextTab key={uri} tabId={tabId} uri={uri} />;
  if (sourceId !== null || (uri !== null && formatRegistry.forUri(uri))) return <SourceTab key={uri ?? sourceId} tabId={tabId} uri={uri} sourceId={sourceId} />;
  return <TabMessage title="이 앱에서 열 수 없는 형식입니다" detail={uri ?? ''} />;
}
registerPanel({ type: DOCUMENT_PANEL, title: '문서', icon: 'file', component: DocumentTab });

/** 문서의 글을 잡고 있는다. 화면이 사라지면 놓는다 */
function useTextModel(uri: Uri): { model: ITextFileModel | null; error: unknown; retry: () => void } {
  const texts = useService(ITextFileService);
  const [state, setState] = useState<{ model: ITextFileModel | null; error: unknown }>({ model: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let left = false;
    let release: (() => void) | undefined;
    texts.acquire(uri).then(
      (reference) => {
        if (left) return reference.dispose();
        release = () => reference.dispose();
        setState({ model: reference.model, error: null });
      },
      (error: unknown) => !left && setState({ model: null, error }),
    );
    return () => {
      left = true;
      release?.();
    };
  }, [texts, uri, attempt]);
  return { ...state, retry: useCallback(() => setAttempt((count) => count + 1), []) };
}

function TextTab({ tabId, uri }: { tabId: string; uri: Uri }) {
  const services = useServices();
  const editors = useService(IEditorService);
  const host = useService(IEditorHost);
  const settings = useService(ISettingsService);
  const isReading = useObservable(settings.observe(ReadingSetting));
  const isRaw = useObservable(settings.observe(RawTextSetting)) && !isOutline(uri);
  const isNarrow = useObservable(settings.observe(LineWidthSetting));
  const fileDisplay = useObservable(settings.observe(OutlineFilesSetting));
  const { model, error, retry } = useTextModel(uri);
  const [view, setView] = useState<IDocumentView | null>(null);
  useReveal(tabId, view);
  const onView = useCallback(
    (next: IDocumentView | null) => {
      setView(next);
      editors.setView(tabId, next);
    },
    [editors, tabId],
  );
  if (error) return <TabMessage title={errorTitle(error)} detail={uri} action={{ label: '다시 열기', run: retry }} />;
  if (!model) return <div className="app-empty"><Spinner label="문서 여는 중" /></div>;
  return (
    <div className="app-fill">
      <TabHeader uri={uri} status={<SaveStatus model={model} />}><ReadingButton isReading={isReading} /><DocumentSideButton tabId={tabId} uri={uri} /></TabHeader>
      <StatusBar model={model} />
      <div className="app-document-stage" data-wide={!isNarrow || undefined}>
        <DocumentSide tabId={tabId} model={model} view={view} />
        <DocumentView model={model} host={host} services={services} editable={!isReading} isRaw={isRaw} fileDisplay={fileDisplay} onView={onView} />
      </div>
    </div>
  );
}

const STATUS_TEXT: Readonly<Record<TextFileStatus['kind'], string>> = { saved: '저장됨', edited: '고치는 중', saving: '저장 중', failed: '저장 안 됨', conflict: '겹침', deleted: '파일 없음' };

function SaveStatus({ model }: { model: ITextFileModel }) {
  const { kind } = useObservable(model.status);
  return <span className="app-save-status" data-status={kind} role="status">{STATUS_TEXT[kind]}</span>;
}

/** 저장이 순조롭지 않을 때만 나온다. 충돌을 푸는 화면은 versions가 얹는다 */
function StatusBar({ model }: { model: ITextFileModel }) {
  const texts = useService(ITextFileService);
  const status = useObservable(model.status);
  const save = () => void texts.save(model.uri).catch(() => undefined);
  if (status.kind === 'failed') {
    return (
      <p className="app-notice" role="alert">
        저장하지 못했습니다: {errorTitle(status.error)}. 글은 이 창에 그대로 있습니다. <Button size="xs" variant="outline" onClick={save}>다시 저장</Button>
      </p>
    );
  }
  if (status.kind === 'deleted') {
    return (
      <p className="app-notice" role="alert">
        파일이 없어졌습니다. 글은 이 창에 그대로 있습니다. <Button size="xs" variant="outline" onClick={save}>새 파일로 저장</Button>
      </p>
    );
  }
  return null;
}
