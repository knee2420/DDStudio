import { plainContentToString } from '@blocknote/core';
import { PreviewPlaceholder, SourceBlockWithPreview } from '@blocknote/react';
import { useEffect, useRef, useState } from 'react';
import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { message } from '../../../browser/messages';
import type { EditorServices } from '../../../common/services';
import { mathConfig, mathRules } from '../common/Math';
import './mathView.css';

const sourceOf = (block: object) => plainContentToString((block as { content: Parameters<typeof plainContentToString>[0] }).content).trim();

/** 앱이 그려 주는 수식. 그리지 못하면 onError로 알린다 */
function Formula({ source, render, onError }: { source: string; render: NonNullable<EditorServices['renderMath']>; onError: (error: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let isLatest = true;
    // 틀린 원문을 적는 동안에는 마지막으로 그린 모양을 남긴다
    const next = document.createElement('div');
    void (async () => render(source, next, true))().then(
      () => {
        if (!isLatest) return;
        box.current?.replaceChildren(next);
        onError(null);
      },
      (error: unknown) => void (isLatest && onError(error instanceof Error ? error.message.split('\n')[0]! : String(error))),
    );
    return () => void (isLatest = false);
  }, [source, render, onError]);
  return <div ref={box} className="dd-math" />;
}

/** 그린 수식. 누르면 원문을 고치는 창이 뜬다 (BlockNote의 SourceBlockWithPreview) */
function MathView({ block, editor, contentRef }: BlockViewProps<typeof mathConfig>) {
  const { services } = editor;
  const source = sourceOf(block);
  const [error, setError] = useState<string | null>(null);
  const render = services.renderMath;
  return (
    <SourceBlockWithPreview
      block={block as never}
      editor={editor as never}
      contentRef={contentRef}
      source={source}
      preview={render ? <Formula source={source} render={render} onError={setError} /> : <pre className="dd-math">{source}</pre>}
      error={error ?? undefined}
      errorPreview={<PreviewPlaceholder error text={message(services, 'math.failed')} />}
      emptySourcePlaceholder={<PreviewPlaceholder text={message(services, 'math.empty')} />}
      sourcePlaceholder={message(services, 'math.placeholder')}
    />
  );
}

/** 다른 프로그램에 붙이면 LaTeX 원문이 된다 */
const MathHtml = ({ block }: BlockViewProps<typeof mathConfig>) => <p>{`$$${sourceOf(block)}$$`}</p>;

export const mathWithView = blockWithView(mathConfig, { ...mathRules, toExternalHTML: MathHtml }, MathView);
