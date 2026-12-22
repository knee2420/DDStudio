import type { ViewContribution } from '../../../browser/viewContribution';
import { WikilinkCompletion } from './WikilinkCompletion';
import './wikilink.css';

/** 문서 목록 */
export const wikilinkView: ViewContribution = {
  name: 'wikilink',
  extensions: [WikilinkCompletion],
};
