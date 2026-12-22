import type { ViewContribution } from '../../../browser/viewContribution';
import { ImageWithView } from './ImageView';

/** 이미지 */
export const imageView: ViewContribution = {
  name: 'image',
  extensions: [ImageWithView],
};
