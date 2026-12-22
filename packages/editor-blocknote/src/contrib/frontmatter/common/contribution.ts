import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { FrontmatterEditing } from './FrontmatterEditing';

/** 문서 속성 */
export const frontmatter: Contribution = {
  name: 'frontmatter',
  extensions: [tiptapExtension(FrontmatterEditing)],
};
