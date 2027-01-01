import { Input } from 'design-kit/core/inputs/input';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { blockWithView, updateProps, type BlockViewProps } from '../../../browser/blockView';
import { message } from '../../../browser/messages';
import { CALLOUT_TYPES, calloutConfig, calloutRules } from '../common/Callout';
import './calloutView.css';

const knownType = (type: string) => CALLOUT_TYPES.find((name) => name === type);

/** 종류와 제목이 있는 머리줄, 그 아래 첫 문단 */
function CalloutHead({ block, editor, contentRef }: BlockViewProps<typeof calloutConfig>) {
  const { services } = editor;
  const { type, title } = block.props;
  const known = knownType(type);

  return (
    <div className="dd-callout-body">
      <div className="dd-controls dd-callout-head" contentEditable={false}>
        <OptionSelect
          label={message(services, 'block.callout')}
          value={known ?? type}
          disabled={!editor.isEditable}
          options={[...(known ? [] : [{ value: type, label: type }]), ...CALLOUT_TYPES.map((name) => ({ value: name as string, label: message(services, `callout.${name}`) }))]}
          onChange={(next) => updateProps(editor, block.id, { type: next })}
        />
        {(editor.isEditable || title) && (
          <Input variant="plain" value={title} readOnly={!editor.isEditable} placeholder={message(services, 'callout.title')} aria-label={message(services, 'callout.title')} onChange={(event) => updateProps(editor, block.id, { title: event.target.value })} />
        )}
      </div>
      <div ref={contentRef} />
    </div>
  );
}

/** 첫 문단과 하위 블록을 함께 감싸는 상자 */
const CalloutBox = ({ block, slotRef }: BlockViewProps<typeof calloutConfig>) => (
  <div className="dd-callout" data-callout={knownType(block.props.type) ?? 'note'}>
    <div ref={slotRef} />
  </div>
);

/** 다른 프로그램에 붙이면 인용이 된다. 종류와 제목은 굵은 글씨로 앞에 둔다 */
const CalloutHtml = ({ block, editor, contentRef, childrenRef }: BlockViewProps<typeof calloutConfig>) => {
  const { type, title } = block.props;
  const known = knownType(type);
  return (
    <blockquote>
      <p>
        <strong>{[known ? message(editor.services, `callout.${known}`) : type, title].filter(Boolean).join(': ')}</strong>
      </p>
      <p ref={contentRef} />
      <div ref={childrenRef} />
    </blockquote>
  );
};

export const calloutWithView = blockWithView(calloutConfig, { ...calloutRules, renderFrame: CalloutBox, toExternalHTML: CalloutHtml }, CalloutHead);
