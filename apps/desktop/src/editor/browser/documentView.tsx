import './documentView.css';
import { Spinner } from 'design-kit/core/display/spinner';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { editorRegistry } from '../common/editorRegistry';
import type { ITextModel } from '../common/textModel';
import { getDocumentLayers, type DocumentLayer } from './documentLayers';
import { DocumentViewHandle } from './documentViewHandle';
import type { EditorHost } from './editorPane';
import { getEditorPane } from './editorPanes';

export interface DocumentViewProps {
  model: ITextModel;
  host: EditorHost;
  editable?: boolean;
  onView?: (view: DocumentViewHandle | null) => void;
}

/** 문서 하나. 어느 편집기든 겉은 같다: 위의 막대, 글, 글 위에 겹치는 것, 스크롤 옆 */
export function DocumentView({ model, host, editable = true, onView }: DocumentViewProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<DocumentViewHandle | null>(null);
  const report = useRef(onView);
  report.current = onView;

  useEffect(() => {
    if (!box) return;
    const handle = new DocumentViewHandle(model, box);
    setView(handle);
    const resize = new ResizeObserver(() => handle.layout());
    resize.observe(box);
    return () => {
      resize.disconnect();
      report.current?.(null);
      handle.dispose();
      setView(null);
    };
  }, [box, model]);

  const onLayout = useCallback(() => view?.layout(), [view]);
  const onReady = useCallback(
    (controls: DocumentViewHandle['controls']) => {
      if (!view) return;
      view.controls = controls;
      report.current?.(controls ? view : null);
    },
    [view],
  );
  const Pane = getEditorPane(editorRegistry.forUri(model.uri)?.id ?? 'text', (load) => (host.measureLoad ? host.measureLoad(model.uri, load) : load()))!;
  return (
    <div className="app-document" onFocus={() => host.onFocusChange(true)} onBlur={() => host.onFocusChange(false)}>
      {view && <Layers place="top" model={model} view={view} />}
      <div className="app-document-body">
        <div ref={setBox} className="app-document-scroll">
          <Suspense fallback={<div className="app-empty"><Spinner label="문서 여는 중" /></div>}>{view && <Pane model={model} editable={editable} host={host} onReady={onReady} onLayout={onLayout} />}</Suspense>
          {view && <Layers place="over" model={model} view={view} />}
        </div>
        {view && <Layers place="edge" model={model} view={view} />}
      </div>
    </div>
  );
}

function Layers({ place, model, view }: { place: DocumentLayer['place']; model: ITextModel; view: DocumentViewHandle }) {
  return getDocumentLayers(place).map(({ id, component: Layer }) => <Layer key={id} model={model} view={view} />);
}
