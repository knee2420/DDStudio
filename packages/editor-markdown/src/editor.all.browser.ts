import type { AnyExtension } from '@tiptap/core';
import type { ViewContribution } from './browser/viewContribution';
import { basicMenuItems, type MenuItem } from './common/menuItem';
import { Services, type EditorServices } from './common/services';
import { blockEditingView } from './contrib/blockEditing/browser/contribution';
import { blockHandleView } from './contrib/blockHandle/browser/contribution';
import { calloutView } from './contrib/callout/browser/contribution';
import { codeBlockView } from './contrib/codeBlock/browser/contribution';
import { columnsView } from './contrib/columns/browser/contribution';
import { diagramView } from './contrib/diagram/browser/contribution';
import { documentEmbedView } from './contrib/documentEmbed/browser/contribution';
import { footnoteView } from './contrib/footnote/browser/contribution';
import { hashtagView } from './contrib/hashtag/browser/contribution';
import { imageView } from './contrib/image/browser/contribution';
import { markerView } from './contrib/marker/browser/contribution';
import { mathView } from './contrib/math/browser/contribution';
import { mediaView } from './contrib/media/browser/contribution';
import { mentionView } from './contrib/mention/browser/contribution';
import { pasteView } from './contrib/paste/browser/contribution';
import { selectionMenuView } from './contrib/selectionMenu/browser/contribution';
import { slashMenuView } from './contrib/slashMenu/browser/contribution';
import { suggestionsView } from './contrib/suggestions/browser/contribution';
import { syncedBlockView } from './contrib/syncedBlock/browser/contribution';
import { tableView } from './contrib/table/browser/contribution';
import { tableOfContentsView } from './contrib/tableOfContents/browser/contribution';
import { tabsView } from './contrib/tabs/browser/contribution';
import { taskListView } from './contrib/taskList/browser/contribution';
import { webEmbedView } from './contrib/webEmbed/browser/contribution';
import { wikilinkView } from './contrib/wikilink/browser/contribution';
import { contribExtensions, contributions } from './editor.all';

/** contrib 화면 등록 목록 */
const viewContributions: ViewContribution[] = [
  calloutView,
  codeBlockView,
  mathView,
  footnoteView,
  taskListView,
  imageView,
  mediaView,
  webEmbedView,
  diagramView,
  tabsView,
  tableOfContentsView,
  mentionView,
  documentEmbedView,
  syncedBlockView,
  blockEditingView,
  columnsView,
  pasteView,
  tableView,
  selectionMenuView,
  suggestionsView,
  markerView,
  blockHandleView,
  slashMenuView,
  wikilinkView,
  hashtagView,
];

/** 모든 기능의 메뉴 항목. 순서가 곧 메뉴의 순서다 */
const menuItems: MenuItem[] = [...basicMenuItems, ...[...contributions, ...viewContributions].flatMap((contribution) => contribution.menuItems ?? [])];

/** 문서 안에 넣은 문서를 몇 겹까지 펼칠지 */
const MAX_DEPTH = 2;

/** 등록한 기능의 확장 모두 (화면). EditorView에 넣는다. 화면 없이 쓸 때는 editor.all.ts의 contribExtensions */
export const contribViewExtensions = (services: EditorServices = {}): AnyExtension[] => assemble(services, 0);

function assemble(services: EditorServices, depth: number): AnyExtension[] {
  const context = { services, menuItems, nested: depth > 0 };
  const views = viewContributions.flatMap(({ extensions }) => (typeof extensions === 'function' ? extensions(context) : extensions));
  // Map은 같은 이름을 다시 넣어도 처음 자리를 지킨다
  const all = new Map([...contribExtensions(services), ...views].map((extension) => [extension.name, extension]));
  all.set('services', Services.configure({ services, nested: depth < MAX_DEPTH ? assemble(services, depth + 1) : null }));
  return [...all.values()];
}
