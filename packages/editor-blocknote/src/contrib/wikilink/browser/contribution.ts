import type { ViewContribution } from '../../../browser/viewContribution';
import { DocumentList } from './DocumentList';
import './wikilink.css';

/** 문서 목록 */
export const wikilinkView: ViewContribution = {
  name: 'wikilink',
  ui: DocumentList,
};
