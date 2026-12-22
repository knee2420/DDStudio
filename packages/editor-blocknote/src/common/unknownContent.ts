import { createExtension } from '@blocknote/core';
import { Fragment, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ySyncPluginKey } from 'y-prosemirror';
import { XmlElement, XmlText, type XmlFragment, type YEvent } from 'yjs';
import type { DocumentEditor } from './DocumentEditor';

const unknownContentKey = new PluginKey<boolean>('unknownContent');

/** 함께 고치는 문서에 이 편집기가 모르는 내용이 있어서 고치기를 멈췄는지. 그동안의 명령은 문서를 바꾸지 않는다 */
export const hasUnknownContent = (editor: DocumentEditor): boolean => unknownContentKey.getState(editor.state) ?? false;

/** 공동 편집 플러그인(y-prosemirror)에서 쓰는 만큼만 적는다 */
interface Binding {
  /** 공유 문서의 요소마다 편집기의 노드. Marker와 커서의 자리를 옮길 때 쓴다 */
  mapping: Map<unknown, unknown>;
  prosemirrorView: unknown;
  initView: (view: unknown) => void;
  destroy: () => void;
  _forceRerender: () => void;
  _prosemirrorChanged: (doc: unknown) => void;
}

/**
 * 이 편집기가 모르는 블록(더 새로운 버전이 넣은 것 등)을 지우지 않게 한다.
 * 그냥 두면 공동 편집 플러그인이 모르는 블록을 모두에게서 지운다. 그런 내용이 있는 동안은 플러그인을 떼어 놓고,
 * 아는 것만 읽기 전용으로 보여 준다. 없어지면 다시 잇는다
 */
export const keepUnknownContent = (fragment: XmlFragment) =>
  createExtension({ key: 'keepUnknownContent', runsBefore: ['ySync'], prosemirrorPlugins: [unknownContentPlugin(fragment)] });

const unknownContentPlugin = (fragment: XmlFragment) =>
  new Plugin<boolean>({
    key: unknownContentKey,
    headless: true,
    state: {
      init: () => false,
      apply: (transaction, unknown) => transaction.getMeta(unknownContentKey) ?? unknown,
    },
    props: { editable: (state) => !unknownContentKey.getState(state) },
    filterTransaction: (transaction, state) => !transaction.docChanged || !unknownContentKey.getState(state) || Boolean(transaction.getMeta(ySyncPluginKey)?.isChangeOrigin),
    view: (view) => {
      const { schema } = view.state;
      const binding: Binding = ySyncPluginKey.getState(view.state)!.binding;
      let stopped = false;

      const show = () => {
        binding.mapping.clear();
        const known = knownNodes(fragment, schema, binding.mapping);
        const { tr } = view.state;
        const { blockGroup, blockContainer, paragraph } = schema.nodes;
        const content = known.length > 0 ? known : [blockGroup.create(null, blockContainer.create(null, paragraph.create()))];
        tr.replaceWith(0, tr.doc.content.size, Fragment.from(content));
        view.dispatch(tr.setMeta(ySyncPluginKey, { isChangeOrigin: true }).setMeta(unknownContentKey, true).setMeta('addToHistory', false));
      };
      const stop = () => {
        stopped = true;
        if (binding.prosemirrorView) binding.destroy();
        // 멈춘 동안에는 플러그인이 다시 잇거나 보내려 해도 하지 않는다
        Object.assign(binding, { prosemirrorView: null, initView: () => undefined, _forceRerender: () => undefined, _prosemirrorChanged: () => undefined });
      };
      const resume = () => {
        stopped = false;
        view.dispatch(view.state.tr.setMeta(unknownContentKey, false));
        for (const name of ['initView', '_forceRerender', '_prosemirrorChanged'] as const) delete (binding as Partial<Binding>)[name];
        binding.initView(view);
        binding._forceRerender();
      };

      const onChange = (events: YEvent<never>[]) => {
        if (!stopped && !events.some((event) => changedParts(event).some((part) => isUnknown(part, schema)))) return;
        if (isUnknown(fragment, schema)) {
          if (!stopped) stop();
          show();
        } else if (stopped) resume();
      };
      // 플러그인보다 먼저 들어야 플러그인이 지우기 전에 멈출 수 있다
      fragment.observeDeep(onChange as never);
      if (isUnknown(fragment, schema)) {
        stop();
        show();
      }
      return { destroy: () => fragment.unobserveDeep(onChange as never) };
    },
  });

type Part = XmlFragment | XmlElement | XmlText;

/** 바뀐 곳. 새로 들어온 블록이거나 글자가 바뀐 글이다 */
function changedParts(event: YEvent<never>): Part[] {
  const target = event.target as unknown as Part;
  if (target instanceof XmlText) return [target];
  return [...event.changes.added].flatMap((item) => item.content.getContent() as Part[]);
}

function isUnknown(part: Part, schema: Schema): boolean {
  if (part instanceof XmlText) {
    return part.toDelta().some(({ attributes = {} }: { attributes?: object }) => Object.keys(attributes).some((name) => !schema.marks[markName(name)]));
  }
  return (part instanceof XmlElement && !schema.nodes[part.nodeName]) || part.toArray().some((child) => isUnknown(child as Part, schema));
}

/** 겹칠 수 있는 서식은 이름 뒤에 `--번호`가 붙는다 */
const markName = (name: string) => name.replace(/--[\w+/=]{8}$/, '');

/** 모르는 블록과 서식을 뺀 내용. 뺀 것은 크기가 0인 것으로 적어 두어 뒤의 자리가 밀리지 않게 한다 */
function knownNodes(parent: XmlFragment, schema: Schema, mapping: Binding['mapping']): ProseMirrorNode[] {
  return (parent.toArray() as Part[]).flatMap((part) => {
    const nodes = part instanceof XmlText ? knownText(part, schema) : knownNode(part as XmlElement, schema, mapping);
    mapping.set(part, part instanceof XmlText ? nodes : (nodes[0] ?? { nodeSize: 0 }));
    return nodes;
  });
}

function knownNode(element: XmlElement, schema: Schema, mapping: Binding['mapping']): ProseMirrorNode[] {
  const children = knownNodes(element, schema, mapping);
  const type = schema.nodes[element.nodeName];
  // 안의 것이 빠져서 모양이 맞지 않으면 함께 뺀다
  return type?.validContent(Fragment.from(children)) ? [type.create(element.getAttributes(), children)] : [];
}

const knownText = (text: XmlText, schema: Schema): ProseMirrorNode[] =>
  text.toDelta().map(({ insert, attributes = {} }: { insert: string; attributes?: Record<string, object> }) =>
    schema.text(insert, Object.entries(attributes).flatMap(([name, attrs]) => schema.marks[markName(name)]?.create(attrs) ?? [])),
  );
