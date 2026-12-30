import type { Anchor, Uri } from 'contracts';
import { locate, quoteAt } from '../../../../editor/common/anchors';
import { readBlocks } from '../../../../editor/common/documentText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import type { SectionNote } from './noteRecords';

export interface NotePlace {
  anchor: Anchor | null;
  isBelow: boolean;
  /** 이 메모로 지은 글이 본문에 있으면 그 자리 */
  written: Anchor | null;
}
/** 빈 줄의 메모는 지은 글이 들어가면 그 글의 메모가 된다 */
export function placeOf(text: string, { uri, anchor, isBelow, revisions }: Pick<SectionNote, 'uri' | 'anchor' | 'isBelow' | 'revisions'>): NotePlace {
  const written = isOutline(uri) ? null : revisions.reduceRight<Anchor | null>((found, revision) => {
    if (found || revision.text.trim() === '') return found;
    const span = locate(uri, text, { kind: 'quote', exact: revision.text.trim(), prefix: '', suffix: '' });
    return span && quoteAt(text, span);
  }, null);
  return isBelow && written ? { anchor: written, isBelow: false, written } : { anchor, isBelow, written };
}

/** 본문의 차례대로. 자리가 없거나 잃은 것은 뒤에 */
export function sortNotes(uri: Uri, text: string, notes: readonly SectionNote[]): SectionNote[] {
  const rows = isOutline(uri) ? new Map(readBlocks(uri, text).map(({ nodeId }, index) => [nodeId, index])) : null;
  const orders = new Map(notes.map((note) => {
    const { anchor, isBelow } = placeOf(text, note);
    if (!anchor) return [note, note.isBelow ? -1 : Infinity];
    if (rows) return [note, anchor.kind === 'node' ? (rows.get(anchor.nodeId) ?? Infinity) : Infinity];
    const span = locate(uri, text, anchor);
    return [note, span ? span.start + (isBelow ? 0.5 : 0) : Infinity];
  }));
  return [...notes].sort((a, b) => (orders.get(a)! === orders.get(b)! ? a.createdAt - b.createdAt : orders.get(a)! - orders.get(b)!));
}

/** 이 자리에 이미 있는 메모. 글이 겹치면 같은 자리다 */
export function noteAt(text: string, notes: readonly SectionNote[], here: { uri: Uri; anchor: Anchor | null; isBelow: boolean }): SectionNote | null {
  const span = here.anchor && locate(here.uri, text, here.anchor);
  return (
    notes.find((note) => {
      const { anchor, isBelow } = placeOf(text, note);
      if (isBelow !== here.isBelow) return false;
      if (!anchor || !here.anchor) return anchor === here.anchor && note.isBelow === here.isBelow;
      if (anchor.kind === 'node' && here.anchor.kind === 'node') return anchor.nodeId === here.anchor.nodeId;
      const own = span && locate(here.uri, text, anchor);
      return Boolean(own && span && own.start < span.end && span.start < own.end);
    }) ?? null
  );
}

/** 파일에서 몇째 줄인지. 아웃라인에는 줄 번호가 없다 */
export function lineOf(text: string, { uri, anchor, isBelow }: { uri: Uri; anchor: Anchor | null; isBelow: boolean }): number | null {
  if (isOutline(uri)) return null;
  if (!anchor) return isBelow ? 1 : null;
  const span = locate(uri, text, anchor);
  return span && text.slice(0, isBelow ? span.end : span.start).split('\n').length + (isBelow ? 1 : 0);
}
