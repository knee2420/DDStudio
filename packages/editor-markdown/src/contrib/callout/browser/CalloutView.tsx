import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Input } from 'design-kit/core/inputs/input';
import { OptionSelect } from 'design-kit/core/inputs/select';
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
        <OptionSelect
          label={message(services, 'block.callout')}
          value={known ?? type}
          disabled={!editor.isEditable}
          options={[...(known ? [] : [{ value: type, label: type }]), ...CALLOUT_TYPES.map((name) => ({ value: name as string, label: message(services, `callout.${name}`) }))]}
          onChange={(next) => updateAttributes({ type: next })}
        />
        {(editor.isEditable || title) && (
          <Input variant="plain" value={title} readOnly={!editor.isEditable} placeholder={message(services, 'callout.title')} aria-label={message(services, 'callout.title')} onChange={(event) => updateAttributes({ title: event.target.value })} />
        )}
      </div>
      <NodeViewContent />
    </NodeViewWrapper>
  );
}

export const CalloutWithView = Callout.extend({ addNodeView: () => ReactNodeViewRenderer(CalloutView) });
