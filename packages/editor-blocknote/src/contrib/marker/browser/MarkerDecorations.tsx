import { Pressable } from 'design-kit/core/inputs/pressable';
import { Decoration, Extension } from '@tiptap/core';
import type { ViewContribution } from '../../../browser/viewContribution';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { DocumentRange } from '../../../common/documentTarget';
import { documentEditorOf } from '../../../common/tiptapExtension';
import { getMarkers, markersChanged, markersIn } from '../common/Marker';
import { nodeIn } from '../common/markerTarget';
import type { Marker } from '../common/markerTypes';
import { markerAnchor, markerSummary } from './markerAnchor';
import { openMarker } from './MarkerCard';
import './markerDecorations.css';

interface Target {
  range: DocumentRange;
  markers: Marker[];
}

/** 대상이 자기 표시를 직접 그린다. 블록과 이미지는 자기 테두리를, 글자는 자기 색을 갖는다 */
export const MarkerDecorations = Extension.create({
  name: 'markerDecorations',
  addDecorations() {
    const editor = documentEditorOf(this.editor);
    return {
      shouldUpdate: ({ tr, oldState, newState }) => tr.docChanged || markersChanged(oldState, newState),
      create: ({ state }) =>
        targetsOf(markersIn(state)).flatMap(({ range: { from, to }, markers }) => {
          // 설명은 첫 대상 옆에 놓는다
          const anchors = markers.filter(({ ranges }) => ranges[0].from === from).map(({ id }) => markerAnchor(id));
          const isNode = nodeIn(state.doc, { from, to }) !== null;
          const { kind } = markers.at(-1)!;
          const target = `--dd-marker-target-${from}`;
          return [
            isNode
              ? Decoration.Node(from, to, { class: 'dd-marker-box', 'data-marker': kind, style: `anchor-name: ${[target, ...anchors].join(', ')}` })
              : Decoration.Inline(from, to, { class: 'dd-marker', 'data-marker': kind }),
            Decoration.Widget(to, () => numbers(editor, markers, isNode ? { positionAnchor: target } : { anchorName: anchors.join(', ') }), {
              side: -1,
              // 번호를 눌러도 커서는 그대로 둔다
              stopEvent: () => true,
              ignoreSelection: true,
              key: JSON.stringify([from, isNode, markers.map(({ id, kind, number, title, text }) => [id, kind, number, title, text])]),
            }),
          ];
        }),
    };
  },
});

/** 본문 밖의 화면(속성, 옆 목차)에 단 표시 */
export const decorateView: ViewContribution['decorateView'] = (editor, view) => {
  const markers = getMarkers(editor).filter((marker) => marker.view === view);
  if (markers.length === 0) return null;
  return {
    key: markers.map(({ id, kind, number, title, text }) => `${id}:${kind}:${number}:${title}:${text}`).join('|'),
    attributes: { 'data-marker': markers.at(-1)!.kind, style: { anchorName: markers.map(({ id }) => markerAnchor(id)).join(', ') } },
    widget: markers.map((marker) => (
      <Pressable key={marker.id} className="dd-marker-number" data-marker={marker.kind} title={markerSummary(marker)} onClick={() => openMarker(editor, marker.id)}>
        {marker.number} <span>{marker.title}</span>
      </Pressable>
    )),
  };
};

/** 같은 대상에 여럿을 달았으면 한 번에 그린다 */
function targetsOf(markers: Marker[]): Target[] {
  const targets = new Map<string, Target>();
  for (const marker of markers) {
    for (const range of marker.ranges) {
      const key = `${range.from}-${range.to}`;
      targets.set(key, { range, markers: [...(targets.get(key)?.markers ?? []), marker] });
    }
  }
  return [...targets.values()];
}

/** 대상 끝의 번호. 누르면 카드가 열린다 */
function numbers(editor: DocumentEditor, markers: Marker[], style: { positionAnchor: string } | { anchorName: string }): HTMLElement {
  const element = document.createElement('span');
  element.className = 'dd-marker-numbers';
  element.contentEditable = 'false';
  Object.assign(element.style, style);
  for (const marker of markers) {
    const button = element.appendChild(document.createElement('button'));
    button.type = 'button';
    button.className = 'dd-marker-number';
    button.dataset.marker = marker.kind;
    button.title = markerSummary(marker);
    button.textContent = String(marker.number);
    button.addEventListener('click', () => openMarker(editor, marker.id));
  }
  return element;
}
