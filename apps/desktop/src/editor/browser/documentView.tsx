import './documentView.css';
import { Spinner } from 'design-kit/core/display/spinner';
import { Profiler, Suspense, useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { claimDrop } from '../../base/browser/dropClaims';
import { onUnexpectedError } from '../../base/common/event';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation';
import { ITelemetryService } from '../../platform/telemetry/common/telemetry';
import { editorRegistry } from '../common/editorRegistry';
import type { ITextModel } from '../common/textModel';
import { findDocumentDrop, isInlineDrag } from './documentDrops';
import { getDocumentLayers, type DocumentLayer } from './documentLayers';
import { DocumentViewHandle } from './documentViewHandle';
import type { EditorHost, EditorPaneProps } from './editorPane';
import { getEditorPane } from './editorPanes';

const EDGE = 48;

export interface DocumentViewProps {
  model: ITextModel;
  host: EditorHost;
  editable?: boolean;
  /** 편집기 대신 파일의 글자 그대로 */
  isRaw?: boolean;
  fileDisplay?: EditorPaneProps['fileDisplay'];
  /** 끌어 놓은 것을 읽을 때 쓴다. 앱 밖의 창(찍기)처럼 비우면 놓기를 받지 않는다 */
  services?: ServicesAccessor;
  onView?: (view: DocumentViewHandle | null) => void;
}

/** 문서 하나. 어느 편집기든 겉은 같다: 위의 막대, 글, 글 위에 겹치는 것, 스크롤 옆 */
export function DocumentView({ model, host, editable = true, isRaw = false, fileDisplay, services, onView }: DocumentViewProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<DocumentViewHandle | null>(null);
  const report = useRef(onView);
  const telemetry = services?.get(ITelemetryService);
  report.current = onView;

  useEffect(() => {
    if (!box) return;
    const handle = new DocumentViewHandle(model, box, telemetry);
    setView(handle);
    const resize = new ResizeObserver(() => handle.layout());
    resize.observe(box);
    return () => {
      resize.disconnect();
      report.current?.(null);
      handle.dispose();
      setView(null);
    };
  }, [box, model, telemetry]);

  const onLayout = useCallback(() => view?.layout(), [view]);
  const onReady = useCallback(
    (controls: DocumentViewHandle['controls']) => {
      if (!view) return;
      view.controls = controls;
      report.current?.(controls ? view : null);
    },
    [view],
  );
  /** 이 자리에서 본문이 받을지. 글 위에 뜬 댓글 같은 것은 스스로 받고, 칸의 가장자리와 Alt는 화면을 나누는 틀에 남긴다 */
  const takes = ({ target, dataTransfer, clientX, clientY, altKey }: globalThis.DragEvent): boolean => {
    const found = dataTransfer && findDocumentDrop(dataTransfer);
    if (!box || !found || !services || !editable || !view?.writing.get()) return false;
    if (target !== box && !(target as Element).closest('.app-block-editor')) return false;
    const { left, right, bottom } = box.getBoundingClientRect();
    return !found.opensTab || (!altKey && clientX >= left + EDGE && clientX <= right - EDGE && clientY <= bottom - EDGE);
  };
  const takesNow = useRef(takes);
  takesNow.current = takes;
  useEffect(() => {
    if (!box) return;
    const claim = claimDrop(box, (event) => takesNow.current(event));
    return () => claim.dispose();
  }, [box]);
  // 편집기보다 먼저 받는다. 편집기는 모르는 것을 끌어 오면 아무것도 하지 않거나 글자로 넣는다
  const dragOver = (event: DragEvent) => {
    if (!takes(event.nativeEvent)) return;
    view!.writing.get()!.showDrop({ x: event.clientX, y: event.clientY }, isInlineDrag(event.dataTransfer));
    event.preventDefault();
    event.stopPropagation();
  };
  const drop = (event: DragEvent) => {
    if (!takes(event.nativeEvent)) return;
    event.preventDefault();
    event.stopPropagation();
    const writing = view!.writing.get()!;
    const found = findDocumentDrop(event.dataTransfer)!;
    const point = { x: event.clientX, y: event.clientY };
    const isInline = isInlineDrag(event.dataTransfer);
    Promise.resolve(found.read(services!, event.dataTransfer.getData(found.type), { uri: model.uri }))
      .then((markdown) => markdown && writing.dropAt(point, markdown, isInline))
      .catch(onUnexpectedError);
  };
  const Pane = getEditorPane((isRaw ? null : editorRegistry.forUri(model.uri)?.id) ?? 'text', (load) => (host.measureLoad ? host.measureLoad(model.uri, load) : load()))!;
  const onRender = telemetry?.onReactRender ?? (() => undefined);
  return (
    <div className="app-document" onFocus={() => host.onFocusChange(true)} onBlur={() => host.onFocusChange(false)}>
      {view && <Layers place="top" model={model} view={view} />}
      <div className="app-document-body">
        <div ref={setBox} className="app-document-scroll" onDragOverCapture={dragOver} onDropCapture={drop}>
          <Suspense fallback={<div className="app-empty"><Spinner label="문서 여는 중" /></div>}>
            {view && (
              <Profiler id="editor.pane" onRender={onRender}>
                <Pane model={model} editable={editable} host={host} fileDisplay={fileDisplay} services={services} onReady={onReady} onLayout={onLayout} />
              </Profiler>
            )}
          </Suspense>
          {view && <div className="app-document-end"><Layers place="end" model={model} view={view} /></div>}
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
