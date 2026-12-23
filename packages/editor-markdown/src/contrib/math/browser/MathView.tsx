import type { Editor } from '@tiptap/core';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useMemo } from 'react';
import { message } from '../../../browser/messages';
import { SourceView } from '../../../browser/SourceView';
import { servicesOf } from '../../../common/services';
import { BlockMath, InlineMath } from '../common/Math';
import './mathView.css';

const EXAMPLE = '\\frac{a}{b}';

/** KaTeX가 읽지 못하면 null. 한글이 섞여도 그리고, 화면을 덮는 크기는 막는다 */
function draw(latex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(latex, { displayMode, strict: 'ignore', maxSize: 20 });
  } catch {
    return null;
  }
}

function Formula({ editor, latex, inline }: { editor: Editor; latex: string; inline: boolean }) {
  const html = useMemo(() => draw(latex, !inline), [latex, inline]);
  if (html !== null) return <span className="dd-math" dangerouslySetInnerHTML={{ __html: html }} />;
  const failed = message(servicesOf(editor), 'math.failed');
  return (
    <span className="dd-source-error" title={failed}>
      {latex}
      {!inline && <small>{failed}</small>}
    </span>
  );
}

const MathView = ({ inline, ...props }: NodeViewProps & { inline: boolean }) => (
  <SourceView {...props} inline={inline} attribute="latex" label="math.source" empty={inline ? 'block.inlineMath' : 'math.empty'} example={EXAMPLE}>
    {(latex) => <Formula editor={props.editor} latex={latex} inline={inline} />}
  </SourceView>
);

export const BlockMathWithView = BlockMath.extend({ addNodeView: () => ReactNodeViewRenderer((props) => <MathView {...props} inline={false} />) });
export const InlineMathWithView = InlineMath.extend({ addNodeView: () => ReactNodeViewRenderer((props) => <MathView {...props} inline />, { as: 'span' }) });
