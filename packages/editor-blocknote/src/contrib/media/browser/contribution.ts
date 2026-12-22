import type { ViewContribution } from '../../../browser/viewContribution';
import { pdfWithView, setYoutubeAddress, youtubeWithView } from './MediaView';

/** PDF와 YouTube. 동영상과 오디오는 BlockNote가 그린다 */
export const mediaView: ViewContribution = {
  name: 'media',
  blocks: { pdf: pdfWithView, youtube: youtubeWithView },
  onAddress: { youtube: setYoutubeAddress },
};
