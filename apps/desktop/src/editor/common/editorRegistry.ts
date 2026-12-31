import type { EditorInfo, FormatInfo } from 'contracts';
import { IMAGE_EXTENSIONS, PDF_EXTENSIONS } from 'editor-blocknote/light';
import { extensionOf } from '../../base/common/path';
import { SOURCE_FORMATS } from '../../platform/documentReader/common/documentReader';

/** 어느 파일을 어느 편집기로 여는지. 편집기를 더하면 여기에 한 줄이 는다 */
const editors = new Map<string, EditorInfo>();
const formats = new Map<string, FormatInfo>();

export const editorRegistry = {
  register(info: EditorInfo): void {
    if (editors.has(info.id)) throw new Error(`이미 있는 편집기입니다: ${info.id}`);
    editors.set(info.id, info);
  },
  list: (): readonly EditorInfo[] => [...editors.values()],
  forUri: (uri: string): EditorInfo | undefined => editorRegistry.list().find((editor) => editor.extensions.includes(extensionOf(uri))),
};

/** 고치지 않고 읽기만 하는 자료의 형식 */
export const formatRegistry = {
  register: (info: FormatInfo): void => void formats.set(info.id, info),
  list: (): readonly FormatInfo[] => [...formats.values()],
  forUri: (uri: string): FormatInfo | undefined => formatRegistry.list().find((format) => format.extensions.includes(extensionOf(uri))),
};

export const isMarkdown = (uri: string): boolean => ['md', 'markdown'].includes(extensionOf(uri));
export const isOutline = (uri: string): boolean => extensionOf(uri) === 'outline';
export const isImage = (uri: string): boolean => (IMAGE_EXTENSIONS as readonly string[]).includes(extensionOf(uri));

editorRegistry.register({
  id: 'document',
  title: '문서',
  extensions: ['md', 'markdown'],
  can: ['read', 'find', 'edit', 'mark', 'capture', 'footnote', 'suggest'],
  operations: ['replaceText', 'insert', 'replace', 'move', 'delete', 'addFootnote', 'editTable', 'setProperty'],
  anchors: ['node', 'quote', 'text'],
  shapes: ['highlight', 'underline', 'box', 'strike', 'bar', 'badge', 'blank', 'dim'],
});
editorRegistry.register({
  id: 'outline',
  title: '아웃라인',
  extensions: ['outline'],
  can: ['read', 'find', 'edit', 'mark', 'suggest'],
  operations: ['replaceText', 'insert', 'replace', 'move', 'delete', 'setDone'],
  anchors: ['node', 'quote'],
  shapes: ['highlight', 'underline', 'strike', 'badge'],
});
editorRegistry.register({
  id: 'text',
  title: '글자 그대로',
  extensions: ['txt', 'json', 'jsonl', 'csv', 'tsv', 'yaml', 'yml', 'toml', 'html', 'css', 'xml', 'js', 'ts', 'tsx', 'jsx', 'py'],
  can: ['read', 'find', 'edit', 'suggest'],
  operations: ['replaceText', 'insert', 'replace', 'move', 'delete'],
  anchors: ['node', 'quote', 'text'],
  shapes: [],
});
const officeExtensions = SOURCE_FORMATS.find((format) => format.id === 'office')?.extensions ?? [];
formatRegistry.register({ id: 'pdf', extensions: [...PDF_EXTENSIONS], anchor: 'page', can: ['open', 'pieces', 'locate', 'capture', 'draw'] });
formatRegistry.register({ id: 'image', extensions: [...IMAGE_EXTENSIONS], anchor: 'page', can: ['open', 'draw'] });
formatRegistry.register({ id: 'office', extensions: [...officeExtensions], anchor: 'text', can: ['open', 'pieces', 'locate', 'draw'] });
