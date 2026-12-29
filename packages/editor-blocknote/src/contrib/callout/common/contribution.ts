import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { calloutConfig, calloutInput, calloutRules, readQuotedCallout, StoredCallout, writeQuotedCallout } from './Callout';

/** 콜아웃 */
export const callout: Contribution = {
  name: 'callout',
  blocks: { callout: blockWithoutView(calloutConfig, calloutRules) },
  extensions: [calloutInput],
  storage: [StoredCallout],
  storageRules: {
    read: { callout: ({ attrs, content }, to) => [{ type: 'callout', props: attrs, ...to.body(content) }], blockquote: readQuotedCallout },
    write: { callout: (block, to) => block.props?.short ? writeQuotedCallout(block, to) : ({ type: 'callout', attrs: block.props, content: to.body(block) }) },
  },
  menuItems: [{ id: 'callout', group: 'text', label: 'block.callout', icon: '!', keywords: ['callout', 'note'], turnInto: 'callout', run: (editor) => insertBlock(editor, { type: 'callout' }) }],
};
