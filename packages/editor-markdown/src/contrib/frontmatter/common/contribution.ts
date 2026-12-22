import type { Contribution } from '../../../common/contribution';
import { FrontmatterEditing } from './FrontmatterEditing';

/** 문서 속성 */
export const frontmatter: Contribution = {
  name: 'frontmatter',
  extensions: [FrontmatterEditing],
};
