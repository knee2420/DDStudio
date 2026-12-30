import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { FrontmatterEditing } from './FrontmatterEditing';

/** 문서 속성 */
export const frontmatter: Contribution = {
  name: 'frontmatter',
  syntax: [
    { name: 'properties', title: '문서 속성', kind: 'text', block: { title: '속성', role: 'properties' }, example: '---\n제목: 보고서\n---\n\n본문' },
  ],
  extensions: [tiptapExtension(FrontmatterEditing)],
};
