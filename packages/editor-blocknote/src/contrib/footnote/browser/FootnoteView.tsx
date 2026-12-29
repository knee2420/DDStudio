import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { message } from '../../../browser/messages';
import { footnoteConfig, footnoteRules } from '../common/Footnote';
import './footnote.css';

const FootnoteText = ({ editor, contentRef }: BlockViewProps<typeof footnoteConfig>) => (
  <div className="dd-footnote-content" data-placeholder={message(editor.services, 'footnote.placeholder')} ref={contentRef} />
);

/** 번호와 내용(하위 블록까지)을 나란히 둔다 */
const FootnoteBox = ({ block, slotRef }: BlockViewProps<typeof footnoteConfig>) => (
  <div className="dd-footnote" data-footnote-text={block.props.label}>
    <div ref={slotRef} />
  </div>
);

/** 다른 프로그램에 붙이면 번호와 내용이 한 문단이 된다 */
const FootnoteHtml = ({ block, contentRef }: BlockViewProps<typeof footnoteConfig>) => (
  <p>
    <sup>{block.props.label}</sup> <span ref={contentRef} />
  </p>
);

export const footnoteWithView = blockWithView(footnoteConfig, { ...footnoteRules, renderFrame: FootnoteBox, toExternalHTML: FootnoteHtml }, FootnoteText);
