import { Pressable } from 'design-kit/core/inputs/pressable';
import { OptionSelect } from 'design-kit/core/inputs/select';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactRenderer, useEditorState } from '@tiptap/react';
import { Input } from 'design-kit/core/inputs/input';
import { useEffect, useRef } from 'react';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { getMarkers } from '../common/Marker';
import { MARKER_KINDS, type MarkerKind } from '../common/markerTypes';
import { markerAnchor } from './markerAnchor';
import './markerCard.css';

const openKey = new PluginKey<string | null>('openMarker');

/** Marker의 카드를 연다. null이면 닫는다 */
export const openMarker = (editor: Editor, id: string | null): void => editor.view.dispatch(editor.state.tr.setMeta(openKey, { id }));

/** 종류와 설명을 고치고 떼는 카드. 적는 대로 바뀌므로 저장 버튼이 없다 */
function MarkerCardPanel({ editor, id }: { editor: Editor; id: string }) {
  const services = servicesOf(editor);
  const card = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const marker = useEditorState({ editor, selector: ({ editor }) => getMarkers(editor).find((marker) => marker.id === id) });
  const gone = marker === undefined;

  useEffect(() => {
    // 메뉴가 편집기로 돌려주는 초점보다 나중에 옮긴다
    const frame = requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);
  // 다른 참여자가 떼거나 대상을 지우면 닫는다
  useEffect(() => {
    if (gone) openMarker(editor, null);
  }, [editor, gone]);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      // 종류를 고르는 목록은 카드 밖에 뜬다
      if (card.current?.contains(event.target as Node) || (event.target as Element).closest?.('.dd-select-positioner')) return;
      openMarker(editor, null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [editor]);

  if (gone) return null;
  const close = () => {
    openMarker(editor, null);
    // 커서가 멀리 있어도 보던 곳에 머문다
    editor.commands.focus(null, { scrollIntoView: false });
  };
  const readOnly = !editor.isEditable;
  return (
    <div
      ref={card}
      className="dd-marker-card"
      role="dialog"
      aria-label={message(services, 'marker.edit')}
      onKeyDown={(event) => {
        // 한글을 조합하는 중의 Enter는 글자를 맺는 것이다
        const done = event.key === 'Escape' || (event.key === 'Enter' && event.target === title.current && !event.nativeEvent.isComposing);
        if (!done) return;
        event.preventDefault();
        close();
      }}
    >
      <div className="dd-controls dd-doc-toolbar">
        <span className="dd-marker-number" data-marker={marker.kind}>
          {marker.number}
        </span>
        <OptionSelect
          label={message(services, 'marker.kind')}
          value={marker.kind}
          disabled={readOnly}
          options={MARKER_KINDS.map((kind) => ({ value: kind, label: message(services, `marker.${kind}`) }))}
          onChange={(kind: MarkerKind) => editor.commands.updateMarker(id, { kind })}
        />
        {marker.author && <small>{marker.author}</small>}
        {!readOnly && (
          <Pressable
            onClick={() => {
              editor.commands.removeMarker(id);
              close();
            }}
          >
            {message(services, 'marker.remove')}
          </Pressable>
        )}
      </div>
      <Input variant="plain" ref={title} defaultValue={marker.title} readOnly={readOnly} placeholder={message(services, 'marker.title')} aria-label={message(services, 'marker.title')} onChange={(event) => editor.commands.updateMarker(id, { title: event.target.value })} />
      <Textarea variant="plain" defaultValue={marker.text} readOnly={readOnly} rows={3} placeholder={message(services, 'marker.text')} aria-label={message(services, 'marker.text')} onChange={(event) => editor.commands.updateMarker(id, { text: event.target.value })} />
    </div>
  );
}

/** 번호나 설명을 누르면 대상 아래에 뜨는 카드 */
export const MarkerCard = Extension.create({
  name: 'markerCard',
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin<string | null>({
        key: openKey,
        state: {
          init: () => null,
          apply: (tr, id) => (tr.getMeta(openKey) as { id: string | null } | undefined)?.id ?? (tr.getMeta(openKey) ? null : id),
        },
        view: () => {
          let panel: ReactRenderer | null = null;
          const close = () => {
            panel?.element.remove();
            panel?.destroy();
            panel = null;
          };
          return {
            update: ({ state }, before) => {
              const id = openKey.getState(state) ?? null;
              if (id === openKey.getState(before)) return;
              close();
              if (id === null) return;
              panel = new ReactRenderer(MarkerCardPanel, { editor, props: { editor, id }, className: 'dd-marker-popup' });
              // 대상이 본문 밖에 있을 수도 있어서 페이지에 바로 놓는다
              Object.assign(panel.element.style, { positionAnchor: markerAnchor(id) });
              document.body.append(panel.element);
            },
            destroy: close,
          };
        },
      }),
    ];
  },
});
