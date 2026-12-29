export type { Heading, HeadingEdit, HeadingMove, MirrorPlace, MirrorResult, ScaffoldNode } from './contract/types';
export { addHeading, headingAt, keepIds, moveHeading, readHeadings, removeHeading, renameHeading, shiftHeading } from './core/headings';
export { spreadMirror } from './core/mirrors';
export { markdownToNodes, nodesToMarkdown, type ToMarkdownOptions } from './core/nodes';
