import type { Contribution } from '../../../common/DocumentEditor';
import { hashtagContent, StoredHashtag, TypedHashtag } from './Hashtag';

/** 태그 */
export const hashtag: Contribution = {
  name: 'hashtag',
  syntax: [
    { name: 'hashtag', title: '태그', kind: 'inline', example: '[tag name="여행/일본"]', attributes: { name: { required: true } }, alternates: ['#여행/일본'] },
  ],
  inlineContents: { hashtag: hashtagContent },
  storage: [StoredHashtag, TypedHashtag],
};
