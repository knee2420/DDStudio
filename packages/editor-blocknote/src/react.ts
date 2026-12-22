// 출구 "./react" : 편집 화면. 모양은 화면마다 옆에 둔 CSS가 함께 온다
// 아래 넷은 다른 CSS보다 먼저 읽는다
import '@blocknote/mantine/style.css';
import './browser/theme.css';
import './browser/tokens.css';
import './browser/shared.css';
export { EditorView } from './browser/EditorView';
export type { EditorViewProps } from './browser/EditorView';
export { contribViewExtensions } from './editor.all.browser';
// 앱이 편집기 둘레에 따로 놓는 화면
export { FindReplacePanel } from './contrib/find/browser/FindReplacePanel';
export { PropertiesView } from './contrib/frontmatter/browser/PropertiesView';
export { MarkerNotes } from './contrib/marker/browser/MarkerNotes';
export type { MarkerNotesProps } from './contrib/marker/browser/MarkerNotes';
export { DocumentOutline } from './contrib/tableOfContents/browser/DocumentOutline';
export { WordCount } from './contrib/wordCount/browser/WordCount';
