import { pageRefsEqual } from '@embedpdf/core';
import { localEngine } from '@embedpdf/engine';
import { interactionPlugin } from '@embedpdf/react/interaction';
import { RenderLayer, renderPlugin } from '@embedpdf/react/render';
import { DocumentGate, usePageList, Viewer, type InitialDocument } from '@embedpdf/react/runtime';
import { SelectionLayer, selectionPlugin, useSelection, useSelectionEvent } from '@embedpdf/react/selection';
import { Stage, stagePlugin, useStage, useStageState } from '@embedpdf/react/stage';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { ChevronLeft, ChevronRight, Minus, MoveHorizontal, Plus } from 'lucide-react';
import { useEffect, useMemo, type ReactNode } from 'react';
import type { ViewProps } from '../../contract/types';
import { groupByPage, toRegion } from '../../core/region';
import { MarkerLayer } from '../../parts/MarkerLayer';
import { useMessages } from '../../parts/messages';
import '../../parts/parts.css';

// 만들 때는 아무것도 하지 않고, 문서를 처음 열 때 워커가 뜬다. 창 하나가 엔진 하나를 함께 쓴다
const engine = localEngine();
const plugins = [stagePlugin(), interactionPlugin(), renderPlugin(), selectionPlugin()];

function Toolbar() {
  const m = useMessages();
  const stage = useStage();
  const { currentPageIndex, pageCount, zoomLevel } = useStageState();
  const tools: { label: string; icon: ReactNode; run: () => void; disabled?: boolean }[] = [
    { label: m.previous, icon: <ChevronLeft size={16} />, run: () => stage.previousPage(), disabled: currentPageIndex <= 0 },
    { label: m.next, icon: <ChevronRight size={16} />, run: () => stage.nextPage(), disabled: currentPageIndex >= pageCount - 1 },
    { label: m.zoomOut, icon: <Minus size={16} />, run: () => stage.zoomOut() },
    { label: m.zoomIn, icon: <Plus size={16} />, run: () => stage.zoomIn() },
    { label: m.fitWidth, icon: <MoveHorizontal size={16} />, run: () => stage.fitWidth() },
  ];
  return (
    <div className="renderer-toolbar" role="toolbar" aria-label={m.toolbar}>
      {tools.map((tool) => (
        <Button key={tool.label} size="sm" variant="ghost" aria-label={tool.label} title={tool.label} disabled={tool.disabled} onClick={tool.run}>
          {tool.icon}
        </Button>
      ))}
      <span aria-live="polite">{currentPageIndex + 1} / {pageCount}</span>
      <span>{Math.round(zoomLevel * 100)}%</span>
    </div>
  );
}

/** 문서가 열린 뒤에만 있다. 바깥 요청과 문서 안의 변화를 잇는다. */
function Bridge({ target, onPageChange, onPickText }: Pick<ViewProps, 'target' | 'onPageChange' | 'onPickText'>) {
  const stage = useStage();
  const selection = useSelection();
  const pages = usePageList();
  const { currentPageIndex, pageCount } = useStageState();

  useEffect(() => {
    if (target) stage.goToPage(target.page - 1);
  }, [stage, target]);
  useEffect(() => {
    if (pageCount > 0) onPageChange?.(currentPageIndex + 1, pageCount);
  }, [currentPageIndex, pageCount, onPageChange]);

  useSelectionEvent(
    (s) => s.onCommitted,
    () => {
      // 여러 쪽에 걸치면 시작한 쪽의 자리를 쓴다
      const ref = selection.listSelectedPages()[0];
      if (!ref || !onPickText) return;
      const index = pages.findIndex((page) => pageRefsEqual(page.ref, ref));
      const page = pages[index];
      if (!page) return;
      const region = toRegion(selection.listRects(ref), page.size);
      if (!region) return;
      // 복사가 금지된 문서는 글을 읽지 못한다. 고르지 않은 것으로 본다
      selection.readText().then(
        (text) => text.trim() && onPickText({ page: index + 1, region, text }),
        () => undefined,
      );
    },
  );
  return null;
}

function ReportError({ message, onError }: { message: string; onError: (message: string) => void }) {
  useEffect(() => onError(message), [message, onError]);
  return null;
}

export default function PdfView({ source, markers, target, onPageChange, onMarkerClick, onPickText, onError }: ViewProps) {
  const m = useMessages();
  const byPage = useMemo(() => groupByPage(markers), [markers]);
  const documents = useMemo(
    // 엔진이 바이트를 워커로 넘기며 비울 수 있어 복사해서 준다
    (): InitialDocument[] => [{ source: { kind: 'bytes', id: source.id, bytes: source.bytes.slice() } }],
    [source],
  );
  return (
    <Viewer key={source.id} engine={engine} plugins={plugins} initialDocuments={documents}>
      <DocumentGate
        fallback={<div className="renderer-notice"><Spinner label={m.loading} /></div>}
        locked={() => <ReportError message="password" onError={onError} />}
        error={(document) => <ReportError message={document.error.message} onError={onError} />}
      >
        <div className="renderer-pdf">
          <Toolbar />
          <Bridge target={target} onPageChange={onPageChange} onPickText={onPickText} />
          <Stage className="renderer-stage">
            {(page) => (
              <>
                <RenderLayer />
                <SelectionLayer />
                <MarkerLayer markers={byPage.get(page.pageIndex + 1) ?? []} onClick={onMarkerClick} />
              </>
            )}
          </Stage>
        </div>
      </DocumentGate>
    </Viewer>
  );
}
