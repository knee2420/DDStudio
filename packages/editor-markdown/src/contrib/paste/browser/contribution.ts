import type { ViewContribution } from '../../../browser/viewContribution';
import { filePaste } from './FilePaste';
import { HtmlPaste } from './HtmlPaste';

/** 붙여 넣기 */
export const pasteView: ViewContribution = {
  name: 'paste',
  extensions: ({ services }) => [HtmlPaste, filePaste(services)],
};
