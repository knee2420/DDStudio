import type { Contribution } from '../../../common/DocumentEditor';
import { dateMention, formatDate, StoredDateMention } from './DateMention';
import { mentionContent, StoredMention } from './Mention';

/** 멘션, 날짜 */
export const mention: Contribution = {
  name: 'mention',
  syntax: [
    { name: 'mention', title: '사람', kind: 'inline', example: '[@ id="hong" label="홍길동"]', attributes: { id: { required: true }, label: {} }, inline: { shows: ({ label }) => (label ? ['label'] : ['id']) } },
    { name: 'dateMention', title: '날짜', kind: 'inline', example: '[date date="2026-12-22" time="09:00"]', attributes: { date: { required: true, note: '`2026-12-22` 모양' }, time: { note: '`09:00` 모양. 있으면 알림이다' } }, inline: { shows: ['date', 'time'] } },
  ],
  inlineContents: { mention: mentionContent, dateMention },
  storage: [StoredMention, StoredDateMention],
  menuItems: [
    { id: 'date', group: 'inline', label: 'date.date', icon: '@', keywords: ['date', 'today', '오늘'], run: (editor) => editor.insertInlineContent([{ type: 'dateMention', props: { date: formatDate(new Date()) } }]) },
  ],
};
