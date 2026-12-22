import type { Contribution } from '../../../common/DocumentEditor';
import { dateMention, formatDate, StoredDateMention } from './DateMention';
import { mentionContent, StoredMention } from './Mention';

/** 멘션, 날짜 */
export const mention: Contribution = {
  name: 'mention',
  inlineContents: { mention: mentionContent, dateMention },
  storage: [StoredMention, StoredDateMention],
  menuItems: [
    { id: 'date', group: 'inline', label: 'date.date', icon: '@', keywords: ['date', 'today', '오늘'], run: (editor) => editor.insertInlineContent([{ type: 'dateMention', props: { date: formatDate(new Date()) } }]) },
  ],
};
