import { annotationKey, pageRefsEqual } from '@embedpdf/core';
import { AnnotationLayer, AnnotationMenu, useAnnotation, useAnnotationState } from '@embedpdf/react/annotation';
import { FormLayer } from '@embedpdf/react/form';
import { LinkLayer } from '@embedpdf/react/link';
import { RenderLayer } from '@embedpdf/react/render';
import { DocumentGate, usePageList, Viewer, type InitialDocument } from '@embedpdf/react/runtime';
import { SelectionClipboard, SelectionLayer, SelectionMenu, useSelection, useSelectionEvent } from '@embedpdf/react/selection';
import { Stage, useStage, useStageState } from '@embedpdf/react/stage';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Tabs } from 'design-kit/core/layout/tabs';
import { Toolbar as Bar } from 'design-kit/core/layout/toolbar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mark, NewMarkKind, PageRegion } from '../../contract/pdf';
import type { RenderMarker, ViewProps } from '../../contract/types';
import { firstPlace } from '../../core/evidence';
import { groupByPage, toRegion } from '../../core/region';
import { MarkerLayer } from '../../parts/MarkerLayer';
import { useMessages } from '../../parts/messages';
import '../../parts/parts.css';
import { engine, plugins } from './engine';
import { MarksPanel } from './panels/MarksPanel';
import { OutlinePanel } from './panels/OutlinePanel';
import { PagesPanel } from './panels/PagesPanel';
import { EMPTY_SEARCH, SearchPanel } from './panels/SearchPanel';
import { Toolbar } from './Toolbar';
import { Unlock } from './Unlock';
import { useRun, useSession, type GoTo, type Run } from './useSession';

type Panel = 'outline' | 'pages' | 'search' | 'marks';
const COLORS = ['#ffd83d', '#7ed491', '#8cc4ff', '#ff9fb2'];

/** 고른 글의 줄별 자리 */
function useSelectedParts() {
  const selection = useSelection();
  const pages = usePageList();
  return useCallback(
    (): PageRegion[] =>
      selection.listSelectedPages().flatMap((ref) => {
        const index = pages.findIndex((page) => pageRefsEqual(page.ref, ref));
        const page = pages[index];
        if (!page) return [];
        return selection.listRects(ref).flatMap((rect) => {
          const region = toRegion([rect], page.size);
          return region ? [{ page: index + 1, region }] : [];
        });
      }),
    [selection, pages],
  );
}

function SelectionBar({ run, editable, onCite }: { run: Run } & Pick<ViewProps, 'editable' | 'onCite'>) {
  const m = useMessages();
  const selection = useSelection();
  const selectedParts = useSelectedParts();
  const mark = async (kind: NewMarkKind) => {
    const parts = selectedParts();
    selection.clear();
    if (parts.length > 0) await run('addMarks', { marks: [{ kind, parts }] });
  };
  const cite = async () => {
    const parts = selectedParts();
    const quote = (await selection.readText().catch(() => '')).trim();
    selection.clear();
    if (quote && parts.length > 0) onCite?.({ quote, parts });
  };
  if (!editable && !onCite) return null;
  return (
    <SelectionMenu>
      <Bar className="renderer-float" aria-label={m.selectionTools}>
        {onCite && <Bar.Item render={<Button size="sm" variant="primary" onClick={() => void cite()} />}>{m.cite}</Bar.Item>}
        {editable && (['highlight', 'underline', 'strikeout', 'note', 'redaction'] as const).map((kind) => (
          <Bar.Item key={kind} render={<Button size="sm" variant="ghost" onClick={() => void mark(kind)} />}>{m[`kind_${kind}`]}</Bar.Item>
        ))}
      </Bar>
    </SelectionMenu>
  );
}

function MarkBar({ run, openMark }: { run: Run; openMark: (id: string) => void }) {
  const m = useMessages();
  const selected = useAnnotationState((state) => state.selected);
  const one = selected.length === 1 ? selected[0]! : null;
  const ids = selected.map((annotation) => annotationKey(annotation.ref));
  if (selected.length === 0) return null;
  return (
    <AnnotationMenu>
      <Bar className="renderer-float" aria-label={m.markTools}>
        {one && 'color' in one && one.subtype !== 'redact' && COLORS.map((color) => (
          <Pressable key={color} className="renderer-swatch" aria-label={`${m.color} ${color}`} style={{ background: color }} onClick={() => void run('updateMark', { id: ids[0]!, color })} />
        ))}
        {one && <Bar.Item render={<Button size="sm" variant="ghost" onClick={() => openMark(ids[0]!)} />}>{m.memo}</Bar.Item>}
        <Bar.Item render={<Button size="sm" variant="ghost" onClick={() => void run('removeMarks', { ids })} />}>{m.remove}</Bar.Item>
      </Bar>
    </AnnotationMenu>
  );
}

function Opened({ markers, target, activeMarker, onPageChange, onMarkerClick, onPickText, onCite, onSave, onSession, approve, editable }: ViewProps) {
  const m = useMessages();
  const stage = useStage();
  const session = useSession();
  const selection = useSelection();
  const annotation = useAnnotation();
  const pages = usePageList();
  const { currentPageIndex, pageCount } = useStageState();
  const selectedParts = useSelectedParts();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [isDark, setIsDark] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState(EMPTY_SEARCH);
  const [activeMark, setActiveMark] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const run = useRun(setMessage);
  const page = currentPageIndex + 1;

  const goTo = useCallback<GoTo>(({ page: number, region }) => {
    const size = pages[number - 1]?.size;
    if (!size) return;
    // 부드럽게 움직이는 도중에 화면 크기가 바뀌면 멈춰 버려서 바로 옮긴다
    if (!region) return stage.goToPage(number - 1, { behavior: 'instant' });
    const rect = { x: region.x * size.width, y: region.y * size.height, width: region.width * size.width, height: region.height * size.height };
    stage.reveal(number - 1, { rect, align: { x: 'center', y: 'center' }, behavior: 'instant' });
  }, [pages, stage]);

  useEffect(() => {
    if (target) goTo(target);
    // 쪽을 옮기거나 지웠다고 예전 목적지로 다시 가지 않는다
  }, [target]);
  useEffect(() => {
    if (pageCount > 0) onPageChange?.(page, pageCount);
  }, [page, pageCount, onPageChange]);
  useEffect(() => session.setApprove(approve), [session, approve]);
  useEffect(() => {
    onSession?.(session);
    return () => onSession?.(null);
  }, [session, onSession]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  // 쪽이 옮겨지면 찾은 자리의 쪽 번호가 틀려진다
  const order = pages.map((one) => one.ref.objectNumber).join();
  useEffect(() => setSearch((previous) => ({ ...previous, matches: null, active: -1 })), [order]);

  useSelectionEvent((s) => s.onCommitted, () => {
    const place = firstPlace(selectedParts());
    if (!place || !onPickText) return;
    // 복사가 금지된 문서는 글을 읽지 못한다. 고르지 않은 것으로 본다
    selection.readText().then((text) => text.trim() && onPickText({ ...place, text }), () => undefined);
  });

  const found = useMemo(
    (): RenderMarker[] => search.matches?.flatMap((match, index) => match.parts.map((part, line) => ({ id: `search:${index}#${line}`, group: `search:${index}`, kind: 'search' as const, label: match.text, ...part }))) ?? [],
    [search.matches],
  );
  const byPage = useMemo(() => groupByPage([...markers, ...found]), [markers, found]);
  const closePanel = () => {
    setPanel(null);
    setSearch(EMPTY_SEARCH);
  };
  const showMark = (mark: Mark) => {
    setActiveMark(mark.id);
    goTo({ page: mark.page, region: mark.parts[0] });
    const shown = editable && annotation.list().find((one) => annotationKey(one.ref) === mark.id);
    if (shown) annotation.selection.select([shown.ref]);
  };

  return (
    <div
      ref={root}
      className="renderer-pdf"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
          event.preventDefault();
          setPanel('search');
        }
      }}
    >
      <Toolbar run={run} goTo={goTo} panelOpen={panel !== null} togglePanel={() => (panel ? closePanel() : setPanel('outline'))} isDark={isDark} toggleDark={() => setIsDark(!isDark)} editable={editable} onSave={onSave} />
      {message && <p className="renderer-message" role="alert">{message}</p>}
      <div className="renderer-body" data-dark={isDark || undefined}>
        {panel && (
          <aside className="renderer-panel" aria-label={m.panel}>
            <Tabs.Root value={panel} onValueChange={(value) => setPanel(value as Panel)}>
              <Tabs.List>
                <Tabs.Tab value="outline">{m.outline}</Tabs.Tab>
                <Tabs.Tab value="pages">{m.pages}</Tabs.Tab>
                <Tabs.Tab value="search">{m.search}</Tabs.Tab>
                <Tabs.Tab value="marks">{m.marks}</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="outline"><OutlinePanel page={page} goTo={goTo} /></Tabs.Panel>
              <Tabs.Panel value="pages"><PagesPanel page={page} goTo={goTo} run={run} editable={editable} onSave={onSave} /></Tabs.Panel>
              <Tabs.Panel value="search"><SearchPanel state={search} setState={setSearch} run={run} editable={editable} show={(match) => { const place = firstPlace(match.parts); if (place) goTo(place); }} /></Tabs.Panel>
              <Tabs.Panel value="marks"><MarksPanel active={activeMark} show={showMark} run={run} editable={editable} /></Tabs.Panel>
            </Tabs.Root>
          </aside>
        )}
        <Stage
          className="renderer-stage"
          overlay={
            <>
              <SelectionBar run={run} editable={editable} onCite={onCite} />
              {editable && <MarkBar run={run} openMark={(id) => { setActiveMark(id); setPanel('marks'); }} />}
            </>
          }
        >
          {(shown) => (
            <>
              <RenderLayer />
              <SelectionLayer />
              <LinkLayer />
              {editable && <FormLayer />}
              {editable && <AnnotationLayer />}
              <MarkerLayer
                press={Pressable}
                markers={byPage.get(shown.pageIndex + 1) ?? []}
                active={panel === 'search' && search.active >= 0 ? `search:${search.active}` : activeMarker}
                onClick={onMarkerClick}
                onContinue={(next) => goTo({ page: next })}
              />
            </>
          )}
        </Stage>
        <SelectionClipboard target={root} />
      </div>
    </div>
  );
}

function ReportError({ message, onError }: { message: string; onError: (message: string) => void }) {
  useEffect(() => onError(message), [message, onError]);
  return null;
}

export default function PdfView(props: ViewProps) {
  const { source, author, onError } = props;
  const m = useMessages();
  const documents = useMemo(
    // 엔진이 바이트를 워커로 넘기며 비울 수 있어 복사해서 준다
    (): InitialDocument[] => [{ source: { kind: 'bytes', id: source.id, bytes: source.bytes.slice() } }],
    [source],
  );
  const identity = useMemo(() => (author ? { displayName: author } : null), [author]);
  return (
    <Viewer key={source.id} engine={engine} plugins={plugins} initialDocuments={documents} identity={identity} renderError={(error) => <ReportError message={String(error)} onError={onError} />}>
      <DocumentGate
        fallback={<div className="renderer-notice"><Spinner label={m.loading} /></div>}
        locked={(document) => <Unlock id={document.id} />}
        error={(document) => <ReportError message={document.error.message} onError={onError} />}
      >
        <Opened {...props} />
      </DocumentGate>
    </Viewer>
  );
}
