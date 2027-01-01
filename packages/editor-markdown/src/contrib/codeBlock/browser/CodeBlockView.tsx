import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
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
        <OptionSelect
          label={message(services, 'code.language')}
          value={language ?? ''}
          disabled={!editor.isEditable}
          // 목록에 없는 언어도 적힌 이름을 지킨다
          options={[{ value: '', label: message(services, 'code.plain') }, ...[...(language && !CODE_LANGUAGES.includes(language) ? [language] : []), ...CODE_LANGUAGES].map((name) => ({ value: name as string, label: name as string }))]}
          onChange={(next) => updateAttributes({ language: next || null })}
        />
        <Pressable aria-pressed={wrap} onClick={() => updateAttributes({ wrap: !wrap })}>
          {message(services, 'code.wrap')}
        </Pressable>
        <Pressable onClick={() => void copy()}>
          {message(services, copied ? 'code.copied' : 'code.copy')}
        </Pressable>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

export const CodeBlockWithView = CodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(CodeBlockView) });
