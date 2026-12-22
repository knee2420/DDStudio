import type { ViewContribution } from '../../../browser/viewContribution';
import { AudioWithView, PdfWithView, VideoWithView } from './MediaView';

/** 동영상, 오디오, PDF */
export const mediaView: ViewContribution = {
  name: 'media',
  extensions: [AudioWithView, PdfWithView, VideoWithView],
};
