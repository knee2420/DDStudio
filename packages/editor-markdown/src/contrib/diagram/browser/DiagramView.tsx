import type { Editor } from '@tiptap/core';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { message } from '../../../browser/messages';
import { SourceView } from '../../../browser/SourceView';
import { servicesOf } from '../../../common/services';
import { Diagram } from '../common/Diagram';
import { drawDiagram } from './drawDiagram';
import './diagramView.css';

const EXAMPLE = 'flowchart LR\n  A[시작] --> B[끝]';
/** 적는 동안에는 잠깐 멈출 때 그린다 */
const DELAY = 200;

function Drawing({ editor, code }: { editor: Editor; code: string }) {
  const services = servicesOf(editor);
  const place = useRef<HTMLDivElement>(null);
  // 틀린 동안에도 마지막으로 그린 그림을 남긴다
  const [svg, setSvg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const drawn = useRef(false);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        void drawDiagram(code, place.current!).then(
          (result) => {
            if (!current) return;
            setSvg(result);
            setError(null);
          },
          (reason: unknown) => {
            if (current) setError(reason instanceof Error ? reason.message : String(reason));
          },
        ),
      drawn.current ? DELAY : 0,
    );
    drawn.current = true;
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code]);

  return (
    <div ref={place} className="dd-diagram">
      {svg && <div role="img" aria-label={message(services, 'block.diagram')} dangerouslySetInnerHTML={{ __html: svg }} />}
      {error !== null && (
        <div className="dd-source-error" title={error}>
          {!svg && code}
          <small>{message(services, 'diagram.failed')}</small>
        </div>
      )}
    </div>
  );
}

const DiagramView = (props: NodeViewProps) => (
  <SourceView {...props} attribute="code" label="diagram.source" empty="diagram.empty" example={EXAMPLE}>
    {(code) => <Drawing editor={props.editor} code={code} />}
  </SourceView>
);

export const DiagramWithView = Diagram.extend({ addNodeView: () => ReactNodeViewRenderer(DiagramView) });
