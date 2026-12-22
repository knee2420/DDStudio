import type { Contribution } from '../../../common/contribution';
import { Image } from './Image';

/** 이미지 */
export const image: Contribution = {
  name: 'image',
  extensions: [Image],
  menuItems: [
    { id: 'image', group: 'media', label: 'block.image', icon: '▣', keywords: ['image', 'picture', '사진'], run: (editor) => editor.commands.insertContent({ type: 'image' }) },
  ],
};
