import type { Contribution } from '../../../common/contribution';
import { DateMention, formatDate } from './DateMention';
import { Mention } from './Mention';

/** 멘션, 날짜 */
export const mention: Contribution = {
  name: 'mention',
  extensions: [Mention, DateMention],
  menuItems: [
    { id: 'date', group: 'inline', label: 'date.date', icon: '@', keywords: ['date', 'today', '오늘'], run: (editor) => editor.commands.insertContent({ type: 'dateMention', attrs: { date: formatDate(new Date()) } }) },
  ],
};
