import { basicBlocks } from './common/basicBlocks';
import type { MarkdownSyntax } from './common/markdownSyntax';
import type { Contribution } from './common/DocumentEditor';
import type { EditorServices } from './common/services';
import { callout } from './contrib/callout/common/contribution';
import { codeBlock } from './contrib/codeBlock/common/contribution';
import { columns } from './contrib/columns/common/contribution';
import { documentEmbed } from './contrib/documentEmbed/common/contribution';
import { find } from './contrib/find/common/contribution';
import { fold } from './contrib/fold/common/contribution';
import { footnote } from './contrib/footnote/common/contribution';
import { frontmatter } from './contrib/frontmatter/common/contribution';
import { hashtag } from './contrib/hashtag/common/contribution';
import { image } from './contrib/image/common/contribution';
import { inlineSuggestion } from './contrib/inlineSuggestion/common/contribution';
import { marker } from './contrib/marker/common/contribution';
import { math } from './contrib/math/common/contribution';
import { media } from './contrib/media/common/contribution';
import { mention } from './contrib/mention/common/contribution';
import { notation } from './contrib/notation/common/contribution';
import { suggestions } from './contrib/suggestions/common/contribution';
import { syncedBlock } from './contrib/syncedBlock/common/contribution';
import { table } from './contrib/table/common/contribution';
import { tableOfContents } from './contrib/tableOfContents/common/contribution';
import { tabs } from './contrib/tabs/common/contribution';
import { taskList } from './contrib/taskList/common/contribution';
import { webEmbed } from './contrib/webEmbed/common/contribution';
import { textHighlight } from './contrib/textHighlight/common/contribution';
import { toggle } from './contrib/toggle/common/contribution';
import { wikilink } from './contrib/wikilink/common/contribution';
import { wrapSelection } from './contrib/wrapSelection/common/contribution';
import { wordCount } from './contrib/wordCount/common/contribution';

/**
 * contrib 등록 목록 (VS Code editor.all.ts와 같은 역할). 화면 없이 쓴다. 메뉴 항목도 이 순서로 나온다.
 * 코어(common, browser)는 contrib를 모르고, contrib는 여기와 editor.all.browser.ts에서만 모인다.
 */
export const contributions: Contribution[] = [
  frontmatter,
  callout,
  codeBlock,
  math,
  taskList,
  toggle,
  image,
  media,
  webEmbed,
  table,
  columns,
  tabs,
  tableOfContents,
  mention,
  footnote,
  wikilink,
  documentEmbed,
  hashtag,
  syncedBlock,
  textHighlight,
  notation,
  find,
  fold,
  wrapSelection,
  inlineSuggestion,
  marker,
  suggestions,
  wordCount,
];

/** 우리가 정한 저장 표기 모두 */
export const markdownSyntax: readonly MarkdownSyntax[] = [basicBlocks, ...contributions].flatMap(({ syntax = [] }) => syntax);

/** 등록한 기능 모두. 화면 없이 쓴다 */
export const contribExtensions = (services: EditorServices = {}): Contribution[] => [{ name: 'services', services }, ...contributions];
