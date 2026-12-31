import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { linePlaces, placeBlocks } from '../common/blockPlaces';
import { childBlocks } from '../common/blocks';
import type { Contribution, DocumentEditor } from '../common/DocumentEditor';
import { documentMarkdown } from '../common/markdown/markdown';
import { readDocumentBlocks } from '../common/markdownDocument';
import { diffShown, withoutIndent, type CompareWords, type DiffPane, type DiffRow, type DiffTone, type PlacedNode } from '../common/shownDiff';

/** 블록 앞의 빈 자리. 나란히 놓인 상대편과 높이를 맞춘다 */
export interface DiffGap {
  height: number;
  /** 상대편에만 있는 블록의 자리인지. 아니면 줄 수가 달라 생긴 틈이다 */
  isEmpty: boolean;
}

interface DiffState {
  pane: DiffPane | null;
  current: string | null;
  gaps: ReadonlyMap<number, DiffGap>;
  /** 자리를 찾아 둔 것. 문서나 pane이 바뀔 때만 다시 찾는다 */
  found: Found;
  decorations: DecorationSet;
}
interface Found {
  marks: Array<(current: string | null) => Decoration>;
  /** 행마다 높이를 맞출 자리. 맞출 수 없는 행은 null */
  anchors: Array<number | null>;
  /** 화면에서 찾지 못한 변경 */
  missing: string[];
}
type DiffMeta = Partial<Pick<DiffState, 'pane' | 'current' | 'gaps'>>;

const NOTHING: Found = { marks: [], anchors: [], missing: [] };
const NO_GAPS: ReadonlyMap<number, DiffGap> = new Map();
const key = new PluginKey<DiffState>('documentDiff');

export const diffStateOf = (editor: DocumentEditor): DiffState => key.getState(editor.state)!;
export const showDiff = (editor: DocumentEditor, meta: DiffMeta): void => editor.view.dispatch(editor.state.tr.setMeta(key, meta).setMeta('addToHistory', false));

/** 원문의 줄로 적힌 변경을 편집기의 블록 위에 칠한다. 문서는 고치지 않는다 */
export const diffDecorations = (extensions: readonly Contribution[], compare: CompareWords) =>
  Extension.create({
    name: 'documentDiff',
    addProseMirrorPlugins: () => [
      new Plugin<DiffState>({
        key,
        state: {
          init: () => ({ pane: null, current: null, gaps: NO_GAPS, found: NOTHING, decorations: DecorationSet.empty }),
          apply(transaction, before, _old, { doc }) {
            const given = transaction.getMeta(key) as DiffMeta | undefined;
            if (!given && !transaction.docChanged) return before;
            const next = { ...before, ...given };
            if (given?.pane !== undefined || transaction.docChanged) {
              next.found = next.pane ? find(doc, next.pane, extensions, compare) : NOTHING;
              next.gaps = given?.gaps ?? NO_GAPS;
            }
            next.decorations = DecorationSet.create(doc, [...next.found.marks.map((mark) => mark(next.current)), ...gapsOf(next.gaps)]);
            return next;
          },
        },
        props: { decorations: (state) => key.getState(state)?.decorations },
      }),
    ],
  });

function find(doc: ProseMirrorNode, { markdown, rows }: DiffPane, extensions: readonly Contribution[], compare: CompareWords): Found {
  const blocks = readDocumentBlocks(markdown, extensions);
  const placesAt = linePlaces(markdown, blocks, placeBlocks(doc, blocks));
  const { schema } = doc.type;
  const converter = documentMarkdown(extensions);
  const read = (text: string): PlacedNode[] => childBlocks(schema.nodeFromJSON(converter.parse(withoutIndent(text))), 0);

  const marks: Found['marks'] = [];
  const shown = new Set<string>();
  let last = -1;
  const anchors = rows.map((row, index) => {
    if (!row) return null;
    const { change, tone, other } = row;
    const places = placesAt(...row.lines);
    if (tone !== null) {
      if (places.length > 0 && change !== null) shown.add(change);
      const own: PlacedNode[] = [];
      for (const { place, part } of places) {
        const isHead = part === 'own' && place.head !== null && !place.holdsText;
        const { from, to } = isHead ? place.head! : place;
        own.push({ node: doc.nodeAt(from)!, from });
        const look = { 'data-diff': tone, ...(change !== null && { 'data-change': change }), ...(part === 'own' && !isHead && { 'data-diff-frame': '' }) };
        marks.push((current) => Decoration.node(from, to, { ...look, ...(change !== null && change === current && { 'data-current': '' }) }));
      }
      if (other && own.length > 0) marks.push(...wordsOf(own, read(other.text), other, compare).map((mark) => () => mark));
    }
    // 앞의 행이 달라졌을 때만 높이가 어긋난다
    const from = places[0]?.place.from;
    const follows = index === 0 || !rows[index - 1] || rows[index - 1]!.tone !== null || tone !== null;
    if (from === undefined || from <= last || !follows || !flows(doc, from)) return null;
    last = from;
    return from;
  });
  const missing = new Set(rows.flatMap((row) => (row?.change && row.tone !== null && !shown.has(row.change) ? [row.change] : [])));
  return { marks, anchors, missing: [...missing] };
}

/** 위에서 아래로 이어지는 자리인지. 옆으로 나란한 열의 안은 저마다 따로 흐른다 */
function flows(doc: ProseMirrorNode, from: number): boolean {
  const $from = doc.resolve(from);
  if ($from.parent.type.name !== 'blockGroup') return false;
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.name === 'column') return false;
  return true;
}

function wordsOf(own: PlacedNode[], theirs: PlacedNode[], { is, gone }: NonNullable<DiffRow['other']>, compare: CompareWords): Decoration[] {
  const diff = diffShown(own, theirs, is, compare);
  return [
    ...diff.words.map(({ from, to }) => Decoration.inline(from, to, { nodeName: is === 'before' ? 'ins' : 'del', class: 'dd-diff-word' })),
    ...diff.cells.map(({ from, to, whole }) => Decoration.node(from, to, { 'data-diff-cell': whole ? 'whole' : 'part' })),
    ...(gone ? diff.gone.map(({ at, text }) => Decoration.widget(at, () => element('del', 'dd-diff-word', text), { side: -1, key: `gone:${text}`, ignoreSelection: true })) : []),
  ];
}

const gapsOf = (gaps: ReadonlyMap<number, DiffGap>) =>
  [...gaps].map(([at, { height, isEmpty }]) =>
    Decoration.widget(
      at,
      () => {
        const gap = element('div', 'dd-diff-gap');
        gap.style.height = `${height}px`;
        gap.toggleAttribute('data-empty', isEmpty);
        return gap;
      },
      { side: -1, key: `gap:${height}:${isEmpty}`, ignoreSelection: true },
    ),
  );

function element(name: 'del' | 'div', className: string, text = ''): HTMLElement {
  const made = document.createElement(name);
  made.className = className;
  made.contentEditable = 'false';
  made.textContent = text;
  return made;
}
