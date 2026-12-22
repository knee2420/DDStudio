import { Document, isMap, parseDocument } from 'yaml';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { EditorError } from '../../../common/editorError';
import { splitFrontmatter } from '../../../common/markdown/frontmatterSource';

export type PropertyValue = string | number | boolean | null | PropertyValue[] | { [key: string]: PropertyValue };
export type Properties = Record<string, PropertyValue>;

/** Markdown 맨 앞의 속성을 읽는다. 없거나 읽을 수 없으면 null */
export function readFrontmatter(markdown: string): Properties | null {
  const { frontmatter } = splitFrontmatter(markdown);
  const yaml = parse(frontmatter);
  return yaml ? (yaml.toJS() ?? {}) : null;
}

/**
 * 속성을 바꾼 Markdown. 넘긴 것만 바뀌고, 값이 undefined면 지운다.
 * 주석과 나머지 속성, 본문은 그대로 둔다. 읽을 수 없는 frontmatter면 고치지 않고 오류를 낸다.
 */
export function writeFrontmatter(markdown: string, changes: Record<string, PropertyValue | undefined>): string {
  const { frontmatter, body } = splitFrontmatter(markdown);
  const next = updateFrontmatter(frontmatter, changes);
  if (next === null) throw new EditorError('invalidFrontmatter');
  return next + body;
}

/** 편집기 문서의 속성. 없거나 읽을 수 없으면 null */
export const getProperties = (editor: DocumentEditor): Properties | null => readFrontmatter(editor.state.doc.attrs.frontmatter);

/** 속성을 바꾼 frontmatter 원문. 읽을 수 없으면 null */
export function updateFrontmatter(frontmatter: string, changes: Record<string, PropertyValue | undefined>): string | null {
  const yaml = frontmatter ? parse(frontmatter) : new Document({});
  if (!yaml) return null;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) yaml.delete(key);
    else yaml.set(key, value);
  }
  if (isMap(yaml.contents) && yaml.contents.items.length === 0 && !yaml.commentBefore && !yaml.comment) return '';
  const separator = /---[ \t]*(\n*)$/.exec(frontmatter)?.[1] || '\n\n';
  return `---\n${yaml.toString({ lineWidth: 0, flowCollectionPadding: /\[ /.test(frontmatter) })}---${separator}`;
}

function parse(frontmatter: string): Document | null {
  const source = /^---[ \t]*\n([\s\S]*?)---[ \t]*\n*$/.exec(frontmatter)?.[1];
  if (source === undefined) return null;
  const yaml = parseDocument(source);
  if (yaml.errors.length > 0 || (yaml.contents !== null && !isMap(yaml.contents))) return null;
  if (yaml.contents === null) yaml.contents = yaml.createNode({}) as never;
  return yaml as unknown as Document;
}
