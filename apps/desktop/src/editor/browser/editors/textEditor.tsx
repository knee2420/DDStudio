import { Textarea } from 'design-kit/core/inputs/textarea';
import { useEffect, useRef, useState } from 'react';
import type { EditorPaneProps } from '../editorPane';

/** 글자 그대로 */
export default function TextEditor({ model, editable, onReady, onLayout }: EditorPaneProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(model.text);
  const view = useRef({}).current;
  useEffect(() => {
    setText(model.text);
    const subscription = model.onDidChange((change) => {
      setText(change.text);
      requestAnimationFrame(onLayout);
    });
    onReady({ focus: () => area.current?.focus() });
    return () => {
      subscription.dispose();
      onReady(null);
    };
  }, [model, onReady, onLayout]);
  return (
    <Textarea
      variant="plain"
      ref={area}
      className="app-text-editor"
      aria-label={model.uri}
      value={text}
      readOnly={!editable}
      spellCheck={false}
      onChange={(event) => model.setText(event.target.value, { origin: 'person', view })}
    />
  );
}
