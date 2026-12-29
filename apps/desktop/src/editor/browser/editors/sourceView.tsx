import type { Anchor, Uri } from 'contracts';
import { DEFAULT_PROVIDERS, RendererView, type RendererViewProps } from 'renderer/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Emitter } from '../../../base/common/event';
import { ObservableValue } from '../../../base/common/observable';
import type { DocumentSelection, IDocumentView } from '../../common/documentView';

type Target = NonNullable<RendererViewProps['target']>;
type Picked = Parameters<NonNullable<RendererViewProps['onPickText']>>[0];

/** PDF와 그림. 고치지 않으므로 자리는 쪽과 네모로 말한다 */
class SourceViewHandle implements IDocumentView {
  private readonly laidOut = new Emitter<void>();
  readonly onDidLayout = this.laidOut.event;
  readonly writing = new ObservableValue(null);
  picked: Picked | null = null;

  constructor(
    readonly uri: Uri,
    readonly element: HTMLElement,
    private readonly go: (target: Target) => void,
  ) {}

  reveal(anchor: Anchor): boolean {
    if (anchor.kind !== 'page') return false;
    const { page, region } = anchor.parts[0]!;
    this.go({ page, region });
    return true;
  }
  selection(): DocumentSelection | null {
    if (!this.picked) return null;
    const { page, region, text } = this.picked;
    return { text, anchor: { kind: 'page', parts: [{ page, region }] } };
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
}
export interface SourceViewProps extends Pick<RendererViewProps, 'source' | 'markers' | 'activeMarker' | 'onMarkerClick' | 'onSession' | 'onPageChange'> {
  uri: Uri;
  onView: (view: IDocumentView | null) => void;
  children?: ReactNode;
}

export default function SourceView({ uri, onView, children, ...view }: SourceViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<SourceViewHandle | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const report = useRef(onView);
  report.current = onView;
  useEffect(() => {
    handle.current = new SourceViewHandle(uri, box.current!, setTarget);
    report.current(handle.current);
    return () => report.current(null);
  }, [uri]);
  return (
    <div ref={box} className="app-source" tabIndex={-1}>
      <RendererView
        providers={DEFAULT_PROVIDERS}
        target={target}
        onPickText={(picked) => {
          handle.current!.picked = picked;
        }}
        {...view}
      />
      {children}
    </div>
  );
}
