import type { Contribution } from '../../../common/DocumentEditor';
import { hashtagContent, StoredHashtag, TypedHashtag } from './Hashtag';

/** 태그 */
export const hashtag: Contribution = {
  name: 'hashtag',
  inlineContents: { hashtag: hashtagContent },
  storage: [StoredHashtag, TypedHashtag],
};
