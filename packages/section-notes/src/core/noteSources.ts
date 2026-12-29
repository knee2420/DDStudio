import type { CommentMaterial } from 'contracts';
import type { SectionNote } from '../contract/note';
import type { NoteSource, SourceKind } from '../contract/sources';
import { refIdsOf } from './noteText';

export const keyOf = ({ uri, sourceId, url, quote, title }: CommentMaterial): string => (quote !== '' ? `quote:${quote}` : (uri ?? sourceId ?? url ?? title));
export function kindOf({ uri, url, title }: CommentMaterial): SourceKind {
  const extension = /\.([^./\\]+)$/.exec(uri ?? title)?.[1]?.toLowerCase() ?? '';
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(extension)) return 'video';
  if (url !== null) return 'web';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'].includes(extension)) return 'image';
  return extension === 'pdf' ? 'pdf' : extension === 'outline' ? 'outline' : 'document';
}

/** 그림으로 보여 줄 수 있는 것 */
export const hasThumbnail = (material: CommentMaterial): boolean => material.uri !== null && ['image', 'pdf'].includes(kindOf(material));

/** 지침에 끼운 것, 이 메모에 더한 것, 문서의 서재를 한 목록으로. 겹치면 하나다 */
export function readSources(note: Pick<SectionNote, 'text' | 'refs' | 'added' | 'excluded'>, own: readonly CommentMaterial[]): NoteSource[] {
  const inLibrary = new Set(own.map(keyOf));
  const excluded = new Set(note.excluded);
  const all = new Map<string, NoteSource>();
  for (const material of [...refIdsOf(note.text).flatMap((id) => note.refs[id] ?? []), ...note.added, ...own]) {
    const key = keyOf(material);
    if (all.has(key)) continue;
    const kind = kindOf(material);
    all.set(key, { key, material, kind, group: material.url !== null ? 'external' : inLibrary.has(key) ? 'library' : 'vault', isChecked: !excluded.has(key) });
  }
  return [...all.values()];
}
/** 모두 켜져 있을 때만 모두 끈다 */
export const toggleAll = (sources: readonly NoteSource[]): string[] => (sources.every(({ isChecked }) => isChecked) ? sources.map(({ key }) => key) : []);
export const toggleOne = (excluded: readonly string[], key: string): string[] => (excluded.includes(key) ? excluded.filter((each) => each !== key) : [...excluded, key]);
/** 더한 것은 켜진 채로 들어간다 */
export function addSources({ added, excluded }: Pick<SectionNote, 'added' | 'excluded'>, materials: readonly CommentMaterial[]): Pick<SectionNote, 'added' | 'excluded'> {
  const known = new Set(added.map(keyOf));
  const given = new Set(materials.map(keyOf));
  return { added: [...added, ...materials.filter((material) => !known.has(keyOf(material)))], excluded: excluded.filter((key) => !given.has(key)) };
}
