import type { Contribution } from '../../../common/DocumentEditor';
import { hashtagContent, StoredHashtag, TYPED_TAG, TypedHashtag } from './Hashtag';

/** 태그 */
export const hashtag: Contribution = {
  name: 'hashtag',
  syntax: [
    {
      name: 'hashtag', title: '태그', kind: 'inline', example: '[tag name="여행/일본"]', attributes: { name: { required: true } }, alternates: ['#여행/일본'],
      inline: { tokens: ['typedHashtag'], shows: ['name'] },
      refers: { to: 'tag', by: 'name', typed: new RegExp(`(?<=^|\\s)${TYPED_TAG}`, 'u') },
    },
  ],
  inlineContents: { hashtag: hashtagContent },
  storage: [StoredHashtag, TypedHashtag],
};
