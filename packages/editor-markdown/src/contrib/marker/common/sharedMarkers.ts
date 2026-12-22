import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import {
  createAbsolutePositionFromRelativePosition,
  createRelativePositionFromJSON,
  createRelativePositionFromTypeIndex,
  getItem,
  Item,
  relativePositionToJSON,
  type Doc,
  type Transaction as SharedTransaction,
} from 'yjs';
import type { DocumentRange } from '../../../common/documentTarget';
import { nodeIn, targetsIn } from './markerTarget';
import type { MarkerContent, MarkerEntry } from './markerTypes';

/** 함께 고치는 문서에 적은 대상의 자리 (Yjs의 상대 위치). 노드는 그 노드를, 글자는 첫 글자와 끝 글자를 가리킨다 */
type Place = { node: unknown } | { from: unknown; to: unknown };

/** 함께 고치는 문서에 본문과 따로 둔다. 본문 속성인 frontmatter와 같은 방식이다 */
const mapsOf = (document: Doc) => ({
  contents: document.getMap<MarkerContent>('markers'),
  places: document.getMap<Place[]>('markerPlaces'),
  /** 되돌리기로 살아난 대상의 새 자리. Yjs는 살아난 것을 되돌린 사람 쪽에서만 옛 자리와 이어 준다. 되돌리기에 기록하지 않는다 */
  restored: document.getMap<Place[]>('markerPlacesRestored'),
});

const sharedOf = (state: EditorState) => ySyncPluginKey.getState(state) ?? null;

/** 함께 고치는 문서에 적힌 Marker. 혼자 쓰는 편집기면 null */
export function readShared(state: EditorState, doc: ProseMirrorNode = state.doc): MarkerEntry[] | null {
  const shared = sharedOf(state);
  if (!shared) return null;
  return [...mapsOf(shared.doc).contents.entries()].map(([id, content]) => ({ id, content, ranges: readRanges(state, doc, id) }));
}

function readRanges(state: EditorState, doc: ProseMirrorNode, id: string): DocumentRange[] {
  const { places, restored } = mapsOf(sharedOf(state)!.doc);
  const [current, again] = [places, restored].map((map) => (map.get(id) ?? []).flatMap((place) => resolve(state, doc, place) ?? []));
  return again.length > current.length ? again : current;
}

/** 이 편집기의 Marker를 함께 고치는 문서에 적는다. 달라진 것만 적는다 */
export function writeShared(state: EditorState, entries: readonly MarkerEntry[]): void {
  const { doc: document } = sharedOf(state)!;
  const { contents, places, restored } = mapsOf(document);
  document.transact(() => {
    for (const { id, content, ranges } of entries) {
      if (!same(contents.get(id), content)) contents.set(id, content);
      if (same(readRanges(state, state.doc, id), ranges)) continue;
      places.set(id, ranges.map((range) => place(state, range)));
      restored.delete(id);
    }
    const ids = new Set(entries.map(({ id }) => id));
    [...contents.keys()].filter((id) => !ids.has(id)).forEach((id) => contents.delete(id));
  }, ySyncPluginKey);
}

/** 다른 참여자나 되돌리기가 바꾼 것을 받는다. 그만둘 때 부를 함수를 돌려준다 */
export function watchShared(state: EditorState, getState: () => EditorState, onChange: () => void): (() => void) | null {
  const shared = sharedOf(state);
  if (!shared) return null;
  const { contents, places, restored } = mapsOf(shared.doc);
  const { undoManager } = yUndoPluginKey.getState(state)!;
  undoManager.addToScope([contents, places]);

  const keepRestored = () => {
    const now = getState();
    shared.doc.transact(() => {
      for (const { id, ranges } of readShared(now)!) {
        const next = ranges.map((range) => place(now, range));
        if (next.length > 0 && !same(places.get(id), next) && !same(restored.get(id), next)) restored.set(id, next);
      }
    });
  };
  // 본문까지 다 받은 뒤에 읽어야 자리가 맞는다
  const maps: unknown[] = [contents, places, restored];
  const receive = ({ changed, local, origin }: SharedTransaction) => {
    if (!(local && origin === ySyncPluginKey) && [...changed.keys()].some((type) => maps.includes(type))) onChange();
  };
  shared.doc.on('afterTransaction', receive);
  undoManager.on('stack-item-popped', keepRestored);
  return () => {
    shared.doc.off('afterTransaction', receive);
    undoManager.off('stack-item-popped', keepRestored);
  };
}

function place(state: EditorState, range: DocumentRange): Place {
  const { doc, type, binding } = sharedOf(state)!;
  /** side 0은 바로 뒤의 것, -1은 바로 앞의 것에 붙는다 */
  const at = (position: number, side: 0 | -1) => {
    const found = createAbsolutePositionFromRelativePosition(absolutePositionToRelativePosition(position, type, binding.mapping), doc)!;
    return relativePositionToJSON(createRelativePositionFromTypeIndex(found.type, found.index, side));
  };
  return nodeIn(state.doc, range) ? { node: at(range.from, 0) } : { from: at(range.from, 0), to: at(range.to, -1) };
}

function resolve(state: EditorState, content: ProseMirrorNode, found: Place): DocumentRange | null {
  const { doc, type, binding } = sharedOf(state)!;
  const at = (json: unknown) => relativePositionToAbsolutePosition(doc, type, createRelativePositionFromJSON(json), binding.mapping);
  if ('node' in found) {
    const from = isAlive(doc, found.node) ? at(found.node) : null;
    const node = from === null || from > content.content.size ? null : content.nodeAt(from);
    return node && !node.isText ? { from: from!, to: from! + node.nodeSize } : null;
  }
  const [from, to] = [at(found.from), at(found.to)];
  return from !== null && to !== null && from < to && to <= content.content.size ? (targetsIn(content, { from, to })[0] ?? null) : null;
}

/** 지웠다가 되돌린 것이면 되살아난 것을 본다 */
function isAlive({ store }: Doc, json: unknown): boolean {
  let { item: id } = createRelativePositionFromJSON(json);
  while (id !== null) {
    const item = getItem(store, id);
    if (!(item instanceof Item) || !item.redone) return item instanceof Item && !item.deleted;
    id = item.redone;
  }
  return false;
}

const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
