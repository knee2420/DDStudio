import type { ViewContribution } from './browser/viewContribution';
import type { EditorServices } from './common/services';
import { calloutView } from './contrib/callout/browser/contribution';
import { columnsView } from './contrib/columns/browser/contribution';
import { documentEmbedView } from './contrib/documentEmbed/browser/contribution';
import { foldView } from './contrib/fold/browser/contribution';
import { footnoteView } from './contrib/footnote/browser/contribution';
import { hashtagView } from './contrib/hashtag/browser/contribution';
import { inlineSuggestionView } from './contrib/inlineSuggestion/browser/contribution';
import { markerView } from './contrib/marker/browser/contribution';
import { mathView } from './contrib/math/browser/contribution';
import { mediaView } from './contrib/media/browser/contribution';
import { mentionView } from './contrib/mention/browser/contribution';
import { notationView } from './contrib/notation/browser/contribution';
import { suggestionsView } from './contrib/suggestions/browser/contribution';
import { syncedBlockView } from './contrib/syncedBlock/browser/contribution';
import { tableOfContentsView } from './contrib/tableOfContents/browser/contribution';
import { tabsView } from './contrib/tabs/browser/contribution';
import { webEmbedView } from './contrib/webEmbed/browser/contribution';
import { wikilinkView } from './contrib/wikilink/browser/contribution';
import { contributions } from './editor.all';

/** contrib 화면 등록 목록. 표, 이미지, 코드 블록처럼 BlockNote가 그리는 것은 여기에 없다 */
const viewContributions: ViewContribution[] = [
  calloutView,
  footnoteView,
  mathView,
  mediaView,
  webEmbedView,
  tabsView,
  tableOfContentsView,
  mentionView,
  documentEmbedView,
  syncedBlockView,
  columnsView,
  suggestionsView,
  markerView,
  inlineSuggestionView,
  wikilinkView,
  hashtagView,
  notationView,
  foldView,
];

/** 문서 안에 넣은 문서를 몇 겹까지 펼칠지 */
const MAX_DEPTH = 2;

/** 등록한 기능 모두 (화면). EditorView에 넣는다. 화면 없이 쓸 때는 editor.all.ts의 contribExtensions */
export const contribViewExtensions = (services: EditorServices = {}): ViewContribution[] => assemble(services, 0);

/** 화면 쪽 묶음을 뒤에 두면, 같은 이름의 블록은 화면이 있는 것으로 바뀐다 */
function assemble(services: EditorServices, depth: number): ViewContribution[] {
  const nested = depth < MAX_DEPTH ? assemble(services, depth + 1) : null;
  return [{ name: 'services', services, nested }, ...contributions, ...viewContributions];
}
