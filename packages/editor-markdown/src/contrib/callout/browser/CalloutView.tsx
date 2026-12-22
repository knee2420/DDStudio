import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { Callout, CALLOUT_TYPES } from '../common/Callout';
import './calloutView.css';

type CalloutType = (typeof CALLOUT_TYPES)[number];

function CalloutView({ node, editor, updateAttributes }: NodeViewProps) {
  const services = servicesOf(editor);
  const { type, title } = node.attrs as { type: string; title: string };
  const known = CALLOUT_TYPES.find((name) => name === type);

  return (
    <NodeViewWrapper className="dd-callout" data-callout={known ?? 'note'}>
      <div className="dd-controls dd-callout-head" contentEditable={false}>
        <select value={known ?? type} disabled={!editor.isEditable} aria-label={message(services, 'block.callout')} onChange={(event) => updateAttributes({ type: event.target.value })}>
          {!known && <option value={type}>{type}</option>}
          {CALLOUT_TYPES.map((name: CalloutType) => (
            <option key={name} value={name}>
              {message(services, `callout.${name}`)}
            </option>
          ))}
        </select>
        {(editor.isEditable || title) && (
          <input value={title} readOnly={!editor.isEditable} placeholder={message(services, 'callout.title')} aria-label={message(services, 'callout.title')} onChange={(event) => updateAttributes({ title: event.target.value })} />
        )}
      </div>
      <NodeViewContent />
    </NodeViewWrapper>
  );
}

export const CalloutWithView = Callout.extend({ addNodeView: () => ReactNodeViewRenderer(CalloutView) });
