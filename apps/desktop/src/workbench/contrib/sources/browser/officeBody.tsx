import type { Anchor, Uri } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import { Emitter } from '../../../../base/common/event';
import { DocumentViewHandle } from '../../../../editor/browser/documentViewHandle';
import type { EmbedProps } from '../../../../editor/browser/embeds';
import { quoteAt } from '../../../../editor/common/anchors';
import type { DocumentSelection, IDocumentView } from '../../../../editor/common/documentView';
import type { ITextModel, TextChange } from '../../../../editor/common/textModel';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { AppError } from '../../../../platform/ipc/common/appError';
import { errorTitle } from '../../../../platform/notification/common/notification';
import { PlanNotice } from '../../../browser/planNotice';
import { TabMessage } from '../../../browser/parts/editor/tabMessage';
import { IEditorHost } from '../../../services/editor/browser/editorHostIdentifier';
import type { SourceBody } from '../../../services/editor/browser/sourceViewModel';
import { IFileService } from '../../../services/files/common/fileService';
import { ISourcesService, type SourceKey } from '../common/sources';

const MarkdownPreview = lazy(() => import('../../../../editor/browser/editors/markdownPreview'));
const TONES = ['info', 'success', 'warning', 'danger', 'muted'] as const;

/** 글로 바꾼 것. 파일이 바뀌면 다시 읽는다 */
function useOfficeText({ uri, sourceId }: SourceKey, enabled: boolean): { text: string | null; error: unknown } {
  const sources = useService(ISourcesService);
  const files = useService(IFileService);
  const [state, setState] = useState<{ text: string | null; error: unknown }>({ text: null, error: null });
  useEffect(() => {
    if (!enabled) return;
    let left = false;
    const load = () => void sources.text({ uri, sourceId }).then((text) => !left && setState({ text, error: null }), (error: unknown) => !left && setState({ text: null, error }));
    load();
    const subscription = files.onDidChange((changes) => changes.some((change) => change.uri === uri) && load());
    return () => {
      left = true;
      subscription.dispose();
    };
  }, [sources, files, uri, sourceId, enabled]);
  return state;
}

/** 바꾼 글은 Markdown이다. 자리를 찾는 일은 문서와 같고, 자리는 글자 위치로 적는다 */
class OfficeView implements IDocumentView {
  private readonly handle: DocumentViewHandle;
  constructor(readonly uri: Uri, readonly element: HTMLElement, private readonly text: string) {
    const model: ITextModel = { uri: `${uri}.md`, text, onDidChange: new Emitter<TextChange>().event, setText() {} };
    this.handle = new DocumentViewHandle(model, element);
  }
  get onDidLayout() {
    return this.handle.onDidLayout;
  }
  get writing() {
    return this.handle.writing;
  }
  layout(): void {
    this.handle.layout();
  }
  rangesOf(anchors: readonly Anchor[]): (Range | null)[] {
    return this.handle.rangesOf(anchors);
  }
  reveal(anchor: Anchor): boolean {
    return this.handle.reveal(anchor);
  }
  selection(): DocumentSelection | null {
    const selected = this.handle.selection();
    if (!selected) return null;
    // 블록 번호는 파일에 남지 않는다. 글로 적는다
    const start = selected.anchor.kind === 'quote' ? -1 : this.text.indexOf(selected.text);
    return { text: selected.text, anchor: start >= 0 ? quoteAt(this.text, { start, end: start + selected.text.length }) : selected.anchor.kind === 'quote' ? selected.anchor : { kind: 'quote', exact: selected.text, prefix: '', suffix: '' } };
  }
  caret(): null {
    return null;
  }
  caretAfter(): boolean {
    return false;
  }
  focus(): void {
    this.element.focus();
  }
  find(): boolean {
    return false;
  }
  dispose(): void {
    this.handle.dispose();
  }
}

/** 워드, 엑셀, 파워포인트. 표와 제목이 살아 있는 글로 보인다. 원래 파일은 고치지 않는다 */
export function OfficeBody({ uri, sourceId, viewUri, model, onView }: ComponentProps<SourceBody>) {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const host = useService(IEditorHost);
  const canRead = entitlements.has('office');
  const { text, error } = useOfficeText({ uri, sourceId }, canRead);
  const { marks } = useObservable(model.marks);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<OfficeView | null>(null);
  const [layouts, setLayouts] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (text === null || !element) return;
    const next = new OfficeView(viewUri, element, text);
    setView(next);
    onView(next);
    // 편집기가 글을 다 그린 뒤에야 자리를 안다
    const drawn = new MutationObserver(() => {
      next.layout();
      setLayouts((count) => count + 1);
    });
    drawn.observe(element, { childList: true, subtree: true });
    return () => {
      drawn.disconnect();
      onView(null);
      next.dispose();
    };
  }, [viewUri, text, onView]);
  useEffect(() => {
    if (!view) return;
    const ranges = view.rangesOf(marks.map(({ anchor }) => anchor));
    const shown = TONES.map((tone) => setHighlight(`app-mark-${tone}`, view, ranges.flatMap((range, index) => (range && marks[index]!.tone === tone ? [range] : []))));
    return () => shown.forEach((each) => each.dispose());
  }, [view, marks, layouts]);
  const click = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const at = document.caretPositionFromPoint(clientX, clientY);
    if (!view || !at) return;
    const index = view.rangesOf(marks.map(({ anchor }) => anchor)).findLastIndex((range) => range?.isPointInRange(at.offsetNode, at.offset));
    if (index >= 0) model.onMarkClick(marks[index]!.id);
  };
  if (!canRead) return <PlanNotice feature="office" detail="워드, 엑셀, 파워포인트, 한글(hwpx), 전자책을 앱 안에서 읽고, 근거로 씁니다." />;
  if (error) return <TabMessage title={errorTitle(error)} detail={AppError.from(error).message} />;
  return (
    <div ref={box} className="app-office" tabIndex={-1} onClick={click}>
      {text === null ? <div className="app-empty"><Spinner label="파일 읽는 중" /></div> : <Suspense fallback={<div className="app-empty"><Spinner label="파일 여는 중" /></div>}><MarkdownPreview key={text} text={text} part={null} services={host.services(viewUri)} /></Suspense>}
    </div>
  );
}

/** 문서 안에 넣었을 때 */
export function OfficeEmbed({ uri }: EmbedProps) {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const host = useService(IEditorHost);
  const canRead = entitlements.has('office');
  const { text, error } = useOfficeText({ uri, sourceId: null }, canRead);
  if (!canRead) return <PlanNotice feature="office" detail="워드, 엑셀, 파워포인트를 문서 안에서 봅니다." />;
  if (error) return <p className="app-embed-missing">{errorTitle(error)}</p>;
  return <div className="app-embed-office"><Suspense fallback={<Spinner label="파일 여는 중" />}>{text !== null && <MarkdownPreview key={text} text={text} part={null} services={host.services(uri)} />}</Suspense></div>;
}
