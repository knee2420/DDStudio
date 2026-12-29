import type { SourceId, Uri } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import type { RenderMarker } from 'renderer';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { baseName } from '../../../../base/common/path';
import { ObservableValue } from '../../../../base/common/observable';
import { useObservable } from '../../../../base/browser/useObservable';
import { ScrollMap, type ScrollMark } from '../../../../editor/browser/scrollMap';
import { formatRegistry } from '../../../../editor/common/editorRegistry';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle } from '../../../../platform/notification/common/notification';
import { IFileService } from '../../../services/files/common/fileService';
import { IEditorService } from '../../../services/editor/common/editorService';
import { getSourceBody, ISourceViewModels, type SourceMark, type SourceViewInfo } from '../../../services/editor/browser/sourceViewModel';
import { ILayoutService } from '../../layout';
import { TabHeader } from './tabHeader';
import { TabMessage } from './tabMessage';
import { useReveal } from './useReveal';

const SourceView = lazy(() => import('../../../../editor/browser/editors/sourceView'));
const IN_FOLDER = new ObservableValue<SourceViewInfo | null>(null);

/** 원문(PDF, 그림, 밖에서 들인 글). 그 위의 마킹과 도구 막대는 자료 기능이 얹는다 */
export function SourceTab({ tabId, uri, sourceId }: { tabId: string; uri: Uri | null; sourceId: SourceId | null }) {
  const editors = useService(IEditorService);
  const extras = useService(ISourceViewModels);
  const layout = useService(ILayoutService);
  const outside = useObservable(sourceId === null ? IN_FOLDER : extras.infoOf(sourceId));
  const [view, setView] = useState<IDocumentView | null>(null);
  useReveal(tabId, view);
  const onView = useCallback(
    (next: IDocumentView | null) => {
      setView(next);
      editors.setView(tabId, next);
    },
    [editors, tabId],
  );
  const title = uri !== null ? baseName(uri) : (outside?.title ?? '자료');
  // 폴더 밖 자료의 이름은 열고 나서야 안다
  useEffect(() => {
    if (outside) layout.updateTab(tabId, { title: outside.title });
  }, [layout, tabId, outside]);
  const format = uri !== null ? formatRegistry.forUri(uri)?.id : outside?.format;
  const Body = format === undefined ? undefined : getSourceBody(format);
  return (
    <div className="app-fill">
      <TabHeader uri={uri} title={title} />
      {extras.toolbars.map((Toolbar, index) => <Toolbar key={index} uri={uri} sourceId={sourceId} view={view} />)}
      {Body ? <Body uri={uri} sourceId={sourceId} viewUri={uri ?? `source:${sourceId}`} model={extras.modelOf(uri, sourceId)} onView={onView} /> : <PagedSource uri={uri} sourceId={sourceId} title={title} view={view} onView={onView} />}
    </div>
  );
}

const toMarkers = (marks: readonly SourceMark[]): RenderMarker[] =>
  marks.flatMap(({ id, anchor, tone, shape, label }) => (anchor.kind === 'page' ? anchor.parts.map((part, index): RenderMarker => ({ id: `${id}#${index}`, group: id, kind: 'evidence', page: part.page, region: part.region, tone, shape, label })) : []));

function PagedSource({ uri, sourceId, title, view, onView }: { uri: Uri | null; sourceId: SourceId | null; title: string; view: IDocumentView | null; onView: (view: IDocumentView | null) => void }) {
  const files = useService(IFileService);
  const model = useService(ISourceViewModels).modelOf(uri, sourceId);
  const { marks, active } = useObservable(model.marks);
  const [state, setState] = useState<{ file: { id: string; bytes: Uint8Array } | null; error: unknown }>({ file: null, error: null });
  const [pageCount, setPageCount] = useState(0);
  useEffect(() => {
    let left = false;
    const load = () =>
      files.readBytes(uri !== null ? { uri } : { sourceId: sourceId! }).then(
        ({ bytes, version }) => !left && setState({ file: { id: `${uri ?? sourceId}@${version}`, bytes }, error: null }),
        (error: unknown) => !left && setState({ file: null, error }),
      );
    void load();
    const subscription = files.onDidChange((changes) => changes.some((change) => change.uri === uri) && void load());
    return () => {
      left = true;
      subscription.dispose();
    };
  }, [files, uri, sourceId]);
  const source = useMemo(() => state.file && { ...state.file, name: title }, [state.file, title]);
  const markers = useMemo(() => toMarkers(marks), [marks]);
  const dots = useMemo(
    () =>
      pageCount === 0
        ? []
        : marks.flatMap(({ id, anchor, tone, label }): ScrollMark[] => {
            if (anchor.kind !== 'page') return [];
            const { page, region } = anchor.parts[0]!;
            return [{ id, position: (page - 1 + region.y) / pageCount, tone, label, onOpen: () => { view?.reveal(anchor); model.onMarkClick(id); } }];
          }),
    [marks, pageCount, view, model],
  );
  if (state.error) return <TabMessage title={errorTitle(state.error)} detail={uri ?? title} />;
  const waiting = <div className="app-empty"><Spinner label="원문 여는 중" /></div>;
  if (!source) return waiting;
  return (
    <Suspense fallback={waiting}>
      <SourceView
        uri={uri ?? `source:${sourceId}`}
        source={source}
        markers={markers}
        activeMarker={active}
        onMarkerClick={(marker) => marker.group && model.onMarkClick(marker.group)}
        onPageChange={(_, count) => setPageCount(count)}
        onView={onView}
      >
        <ScrollMap label="마킹한 자리" marks={dots} />
      </SourceView>
    </Suspense>
  );
}
