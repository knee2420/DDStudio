import { Extension, type CommandProps } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ySyncPluginKey } from 'y-prosemirror';
import { participantName } from '../../../common/collaboration';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { documentEditorOf } from '../../../common/tiptapExtension';
import { findRangesIn } from '../../../common/markdownEditing';
import { followTarget, targetsIn } from './markerTarget';
import type { Marker, MarkerEntry, MarkerText, NewMarker } from './markerTypes';
import { readShared, watchShared, writeShared } from './sharedMarkers';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    marker: {
      /** Marker를 단다. 대상이 없거나 둘 이상이면 하지 않는다 */
      addMarker: (marker: NewMarker) => ReturnType;
      /** 종류와 설명을 고친다 */
      updateMarker: (id: string, changes: Partial<MarkerText>) => ReturnType;
      /** Marker를 뗀다. 대상은 그대로다 */
      removeMarker: (id: string) => ReturnType;
    };
  }
}

type Edit = (entries: readonly MarkerEntry[], tr: Transaction) => readonly MarkerEntry[];

const markersKey = new PluginKey<readonly MarkerEntry[]>('markers');
const SHARED = 'shared';

const edit = ({ tr, dispatch }: CommandProps, change: Edit): true => {
  if (dispatch) tr.setMeta(markersKey, [...((tr.getMeta(markersKey) as Edit[] | undefined) ?? []), change]);
  return true;
};
const entriesOf = (state: EditorState) => markersKey.getState(state) ?? [];
const newId = () => `m${Math.random().toString(36).slice(2, 12)}`;

/** 문서에 단 Marker. 글을 고치면 대상을 따라가고, 함께 고치는 문서에서는 참여자 모두가 같은 것을 본다 */
export const Markers = Extension.create({
  name: 'markers',
  addCommands: () => ({
    addMarker: ({ at, id = newId(), kind = 'note', title = '', text = '' }) => (props) => {
      const { tr, state } = props;
      const editor = documentEditorOf(props.editor);
      const view = 'view' in at ? at.view : undefined;
      const found = 'view' in at ? [] : findRangesIn(editor, tr.doc, at);
      const ranges = found.length === 1 ? targetsIn(tr.doc, found[0]) : [];
      if ((view === undefined && ranges.length === 0) || entriesOf(state).some((entry) => entry.id === id)) return false;
      const author = participantName(editor);
      const start = tr.steps.length;
      return edit(props, (entries, done) => {
        const number = Math.max(0, ...entries.map(({ content }) => content.number)) + 1;
        const content = { kind, title, text, number, author, ...(view === undefined ? {} : { view }) };
        return [...entries, { id, content, ranges: ranges.flatMap((range) => followTarget(range, done, start) ?? []) }];
      });
    },
    updateMarker: (id, changes) => (props) =>
      entriesOf(props.state).some((entry) => entry.id === id) && edit(props, (entries) => entries.map((entry) => (entry.id === id ? { ...entry, content: { ...entry.content, ...changes } } : entry))),
    removeMarker: (id) => (props) => entriesOf(props.state).some((entry) => entry.id === id) && edit(props, (entries) => entries.filter((entry) => entry.id !== id)),
  }),
  addProseMirrorPlugins: () => [
    new Plugin<readonly MarkerEntry[]>({
      key: markersKey,
      // 화면 없는 편집기(에이전트)에서도 켠다
      headless: true,
      state: {
        init: () => [],
        apply: (tr, entries, state) => {
          const change = tr.getMeta(markersKey) as Edit[] | typeof SHARED | undefined;
          if (change === SHARED || tr.getMeta(ySyncPluginKey)) return readShared(state, tr.doc) ?? entries;
          // 속성만 바뀌었으면 자리는 그대로다
          let moved = false;
          tr.mapping.maps.forEach((map) => map.forEach(() => (moved = true)));
          const followed = moved ? entries.map((entry) => ({ ...entry, ranges: entry.ranges.flatMap((range) => followTarget(range, tr) ?? []) })) : entries;
          return (change ?? []).reduce((list, apply) => apply(list, tr), followed);
        },
      },
      view: (view) => {
        const stop = watchShared(view.state, () => view.state, () => view.dispatch(view.state.tr.setMeta(markersKey, SHARED)));
        if (!stop) return {};
        return {
          update: ({ state }, before) => {
            if (entriesOf(state) !== entriesOf(before)) writeShared(state, entriesOf(state));
          },
          destroy: stop,
        };
      },
    }),
  ],
});

/** 지금 달려 있는 Marker. 본문 밖의 화면이 먼저, 그다음은 문서의 순서다. 대상이 지워진 것은 없는 것으로 친다 */
export const markersIn = (state: EditorState): Marker[] =>
  entriesOf(state)
    .filter(({ content, ranges }) => content.view !== undefined || ranges.length > 0)
    .map(({ id, content, ranges }) => ({ id, ...content, ranges }))
    .sort((one, other) => (one.ranges[0]?.from ?? -1) - (other.ranges[0]?.from ?? -1) || one.number - other.number);

/** Marker나 그 자리가 달라졌는지 */
export const markersChanged = (before: EditorState, after: EditorState): boolean => entriesOf(before) !== entriesOf(after);

export const getMarkers = (editor: DocumentEditor): Marker[] => markersIn(editor.state);
