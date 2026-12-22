import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useState } from 'react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { CODE_LANGUAGES, CodeBlock } from '../common/CodeBlock';
import './codeBlockView.css';

function CodeBlockView({ node, editor, updateAttributes }: NodeViewProps) {
  const services = servicesOf(editor);
  const { language, wrap } = node.attrs as { language: string | null; wrap: boolean };
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(node.textContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <NodeViewWrapper className="dd-code-block" data-wrap={wrap}>
      <div className="dd-controls dd-code-bar" contentEditable={false}>
        <select value={language ?? ''} disabled={!editor.isEditable} aria-label={message(services, 'code.language')} onChange={(event) => updateAttributes({ language: event.target.value || null })}>
          <option value="">{message(services, 'code.plain')}</option>
          {/* 목록에 없는 언어도 적힌 이름을 지킨다 */}
          {language && !CODE_LANGUAGES.includes(language) && <option value={language}>{language}</option>}
          {CODE_LANGUAGES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button type="button" aria-pressed={wrap} onClick={() => updateAttributes({ wrap: !wrap })}>
          {message(services, 'code.wrap')}
        </button>
        <button type="button" onClick={() => void copy()}>
          {message(services, copied ? 'code.copied' : 'code.copy')}
        </button>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

export const CodeBlockWithView = CodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(CodeBlockView) });
