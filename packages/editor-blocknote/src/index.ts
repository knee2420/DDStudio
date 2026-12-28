// 출구 "." : 화면 없이 쓰는 편집기 (headless)
export { hasUnknownContent } from './common/collaboration';
export type { CollaborationSession } from './common/collaborationSession';
export { createEditor } from './common/createEditor';
export type { CreateEditorOptions } from './common/createEditor';
export type { DocumentRange, DocumentTarget } from './common/documentTarget';
export { EditorError } from './common/editorError';
export { DocumentEditor } from './common/DocumentEditor';
export type { Contribution } from './common/DocumentEditor';
export { parseMarkdown, serializeMarkdown } from './common/markdown/markdown';
export type { Measure, MeasuredWork } from './common/measure';
export { findRanges, readMarkdown } from './common/markdownEditing';
export type { BookmarkInfo, DocumentItem, DocumentLocation, EditorServices, MentionItem } from './common/services';
export { getProperties, readFrontmatter, writeFrontmatter } from './contrib/frontmatter/common/frontmatter';
export { propertyKind } from './contrib/frontmatter/common/propertyKind';
export { getMarkers } from './contrib/marker/common/Marker';
export { MARKER_KINDS } from './contrib/marker/common/markerTypes';
export type { Marker, MarkerKind, MarkerText, NewMarker, ViewTarget } from './contrib/marker/common/markerTypes';
export { contribExtensions } from './editor.all';
