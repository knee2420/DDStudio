import type { Contribution } from '../../../common/contribution';
import { Callout } from './Callout';

/** 콜아웃 */
export const callout: Contribution = {
  name: 'callout',
  extensions: [Callout],
  menuItems: [
    { id: 'callout', group: 'text', label: 'block.callout', icon: '!', keywords: ['callout', 'note'], turnInto: true, run: (editor) => editor.commands.setCallout() },
  ],
};
