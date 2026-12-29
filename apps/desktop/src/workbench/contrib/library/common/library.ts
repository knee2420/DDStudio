import { DocumentSource, type Citation, type CommentMaterial, type CitationId, type DocumentSourceId, type Uri } from 'contracts';
import type { IObservable } from '../../../../base/common/observable';
import { readBlocks } from '../../../../editor/common/documentText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineRecords } from '../../../../platform/storage/common/records';

export const LibraryRecords = defineRecords('library', DocumentSource);
export const LIBRARY_SIDE = 'library';
/** 고른 글을 이 문서의 서재에 따 둔다 */
export const ClipToLibrary = defineCommand('library.clip');
export const ShowLibrary = defineCommand('library.show');

export type NewDocumentSource = Pick<DocumentSource, 'kind' | 'title'> & Partial<Omit<DocumentSource, 'documentSourceId' | 'uri' | 'createdAt' | 'updatedAt'>>;

export const ILibraryService = createServiceIdentifier<ILibraryService>('libraryService');
/** 문서마다 모아 둔 자료. 체크한 것은 AI가 그 문서의 근거로 읽는다 */
export interface ILibraryService {
  readonly all: IObservable<readonly DocumentSource[]>;
  /** 이미 있으면 있던 것을 준다 */
  add(uri: Uri, source: NewDocumentSource): Promise<DocumentSource>;
  include(ids: readonly DocumentSourceId[], isIncluded: boolean): Promise<void>;
  remove(id: DocumentSourceId): Promise<void>;
  /** 문서로 보낼 때 자료도 함께 */
  copy(from: Uri, to: Uri): Promise<void>;
}

/** 자료가 본문에 쓰인 한 자리. 화면에 보이는 글의 자리다 */
export interface LibraryUse {
  start: number;
  end: number;
  text: string;
}
export interface LibraryEntry {
  key: string;
  source: DocumentSource;
  /** 담아 두지 않고 본문에서 찾은 것 */
  isFound: boolean;
  uses: LibraryUse[];
}

const LINK = /!?\[\[([^\]|#\n]+)(#[^\]|\n]+)?(?:\|([^\]\n]+))?\]\]/g;
const CITATION = /\[([^\]\n]+)\]\(#cite-([\w-]+)[^)]*\)/g;
const WEB = /(?<!!)\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** 담아 둔 것과 본문에 적힌 것을 한 목록으로 */
export function readLibrary(uri: Uri, text: string, kept: readonly DocumentSource[], find: { citation(id: CitationId): Citation | undefined; file(target: string): Uri }): LibraryEntry[] {
  const entries: LibraryEntry[] = kept.map((source) => ({ key: source.documentSourceId, source, isFound: false, uses: [] }));
  const use = (is: (source: DocumentSource) => boolean, make: () => NewDocumentSource, place: LibraryUse) => {
    let entry = entries.find(({ source }) => is(source));
    if (!entry) {
      const source = createDocumentSource(uri, make(), '', 0);
      entry = { key: `found:${source.fileUri ?? source.citationId ?? source.url}`, source, isFound: true, uses: [] };
      entries.push(entry);
    }
    entry.uses.push(place);
  };
  for (const match of text.matchAll(CITATION)) {
    const [, label = '', id = ''] = match;
    const start = match.index + 1;
    use((source) => source.citationId === id, () => ({ kind: 'citation', citationId: id, title: find.citation(id)?.title ?? label, excerpt: find.citation(id)?.abstract.slice(0, 280) ?? '' }), { start, end: start + label.length, text: label });
  }
  for (const match of text.matchAll(LINK)) {
    const target = match[1]!.trim();
    const file = find.file(target);
    if (file === uri) continue;
    const label = match[3] ?? target;
    const start = match.index + match[0].indexOf(label);
    use((source) => source.kind === 'file' && source.fileUri === file, () => ({ kind: 'file', fileUri: file, title: nameOf(file) }), { start, end: start + label.length, text: label });
  }
  for (const match of text.matchAll(WEB)) {
    const [, label = '', url = ''] = match;
    const start = match.index + 1;
    use((source) => source.url === url, () => ({ kind: 'web', url, title: label }), { start, end: start + label.length, text: label });
  }
  // 따온 글은 본문에 그대로 적혔을 때
  for (const entry of entries) {
    const { kind, excerpt } = entry.source;
    if (kind !== 'excerpt' || excerpt.length < 4) continue;
    for (let at = text.indexOf(excerpt); at >= 0; at = text.indexOf(excerpt, at + excerpt.length)) entry.uses.push({ start: at, end: at + excerpt.length, text: excerpt });
  }
  return entries;
}
export const isExcerpt = ({ source }: LibraryEntry): boolean => source.kind === 'excerpt' || source.kind === 'citation';
export const nameOf = (uri: Uri): string => (uri.split('/').at(-1) ?? uri).replace(/\.(md|outline)$/i, '');

export const createDocumentSource = (uri: Uri, given: NewDocumentSource, id: string, now: number): DocumentSource => ({
  excerpt: '', fileUri: null, sourceId: null, citationId: null, url: null, anchor: null, origin: 'person', included: true, ...given, documentSourceId: id, uri, createdAt: now, updatedAt: now,
});
/** AI에게 읽힐 수 있는 모양으로. 따온 글은 그 글만, 파일은 전체를 */
export const materialOf = ({ title, kind, excerpt, fileUri, sourceId, url, anchor }: DocumentSource): CommentMaterial => ({ title, quote: kind === 'file' ? '' : excerpt, detail: '', uri: fileUri, sourceId, url, anchor });
/** 자료가 적혔는지 볼 글. 아웃라인은 불릿의 글만 이어서 본다 */
export const textForLibrary = (uri: Uri, text: string): string => (isOutline(uri) ? readBlocks(uri, text).map((block) => block.text).join('\n') : text);
export function isSameSource(a: DocumentSource, b: DocumentSource): boolean {
  if (a.uri !== b.uri || a.kind !== b.kind) return false;
  if (a.kind === 'excerpt') return a.excerpt === b.excerpt && a.fileUri === b.fileUri;
  return (['fileUri', 'sourceId', 'citationId', 'url'] as const).some((key) => a[key] !== null && a[key] === b[key]);
}
