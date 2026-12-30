import type { Contribution } from './DocumentEditor';
import { ownInput } from './ownInput';
import { tiptapExtension } from './tiptapExtension';
import { MarkdownEditing } from './markdownEditing';
import { StoredDetails } from './storedDetails';

/** 기능과 관계없이 늘 켜는 것 */
export const basicEditing: Contribution = {
  name: 'basicEditing',
  extensions: [ownInput, tiptapExtension(StoredDetails), tiptapExtension(MarkdownEditing)],
};
