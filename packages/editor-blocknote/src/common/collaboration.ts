import { createExtension, type ExtensionFactoryInstance } from '@blocknote/core';
import type { CollaborationOptions } from '@blocknote/core/yjs';
import { Extension, type JSONContent } from '@tiptap/core';
import { Plugin, type PluginKey, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { prosemirrorJSONToYXmlFragment, yCursorPluginKey, ySyncPluginKey, yUndoPluginKey } from 'y-prosemirror';
import type { Doc, XmlFragment } from 'yjs';
import type { CollaborationSession } from './collaborationSession';
import type { DocumentEditor } from './DocumentEditor';
import { keepUnknownContent } from './unknownContent';

export { hasUnknownContent } from './unknownContent';

const fragmentOf = (document: Doc): XmlFragment => document.getXmlFragment('default');

/** BlockNote의 공동 편집에 넘길 것 */
export const collaborationOptions = ({ document, awareness, user }: CollaborationSession): CollaborationOptions => ({
  fragment: fragmentOf(document),
  user,
  provider: { awareness },
  showCursorLabels: 'always',
});

/** 처음 내용을 함께 고치는 문서에 맞추고, 본문 말고 frontmatter도 주고받는다 */
export const sharedContent = ({ document }: CollaborationSession, content: ExtensionFactoryInstance): ExtensionFactoryInstance[] => [
  content,
  createExtension({ key: 'fillSharedContent', tiptapExtensions: [fillSharedContent(document)] }),
  createExtension({ key: 'shareFrontmatter', dependsOn: ['ySync'], prosemirrorPlugins: [shareFrontmatter(document)] }),
  keepUnknownContent(fragmentOf(document)),
];

/** 함께 고치는 문서가 비어 있으면 처음 내용으로 채운다. 본문은 공동 편집 플러그인이 여기서 읽어 간다 */
const fillSharedContent = (document: Doc) =>
  Extension.create({
    name: 'fillSharedContent',
    // initialContent가 처음 내용을 넣은 뒤에 본다
    priority: 1,
    onBeforeCreate() {
      const fragment = fragmentOf(document);
      const attributes = document.getMap<string>('attributes');
      const { options, schema } = this.editor;
      if (fragment.length === 0) {
        const initial = options.content as JSONContent;
        document.transact(() => {
          prosemirrorJSONToYXmlFragment(schema, initial, fragment);
          attributes.set('frontmatter', initial.attrs?.frontmatter ?? '');
        });
      }
      options.content = { type: 'doc', attrs: { frontmatter: attributes.get('frontmatter') ?? '' }, content: [EMPTY] };
    },
  });

const EMPTY: JSONContent = { type: 'blockGroup', content: [{ type: 'blockContainer', attrs: { id: 'initialBlockId' }, content: [{ type: 'paragraph' }] }] };

/** Yjs는 본문만 옮긴다. frontmatter는 문서의 속성이라 따로 주고받는다 */
function shareFrontmatter(document: Doc): Plugin {
  const attributes = document.getMap<string>('attributes');
  return new Plugin({
    headless: true,
    view: (view) => {
      const receive = () => {
        const next = attributes.get('frontmatter') ?? '';
        if (next === view.state.doc.attrs.frontmatter) return;
        // 받은 것이라고 적어야 모르는 내용이 있어 고치기를 멈춘 동안에도 들어온다
        view.dispatch(view.state.tr.setDocAttribute('frontmatter', next).setMeta(ySyncPluginKey, { isChangeOrigin: true }));
      };
      yUndoPluginKey.getState(view.state)!.undoManager.addToScope(attributes);
      attributes.observe(receive);
      return {
        update: ({ state }) => {
          const { frontmatter } = state.doc.attrs;
          if (frontmatter !== (attributes.get('frontmatter') ?? '')) document.transact(() => attributes.set('frontmatter', frontmatter), ySyncPluginKey);
        },
        destroy: () => attributes.unobserve(receive),
      };
    },
  });
}

/** 함께 고칠 때 이 참여자의 이름. 혼자 쓰는 편집기면 null */
export const participantName = (editor: DocumentEditor): string | null => editor.participant?.name ?? null;

/** 다른 참여자가 고친 것이 들어온 변경인지 */
export const isChangeOrigin = (transaction: Transaction): boolean => Boolean(transaction.getMeta(ySyncPluginKey)?.isChangeOrigin);

/**
 * 화면 없는 편집기(에이전트)를 잇는다.
 * 공동 편집 플러그인은 화면이 붙어야 돌기 시작하므로, 그 플러그인들이 쓰는 만큼만 화면을 흉내 낸다.
 * 다른 플러그인도 `headless: true`를 적으면 함께 켠다.
 */
export function joinWithoutView({ _tiptapEditor: editor }: DocumentEditor): void {
  const view = {
    get state() {
      return editor.state;
    },
    dispatch: (transaction: Transaction) => editor.view.dispatch(transaction),
    hasFocus: () => true,
    isDestroyed: false,
    root: {},
    // 고른 자리가 화면에 있는지 물을 때 쓴다. 화면이 없으니 없다고 답한다
    _root: { getSelection: () => null },
    dom: Object.assign(new EventTarget(), { ownerDocument: { getSelection: () => null } }),
  } as unknown as EditorView;

  const shared = [ySyncPluginKey, yUndoPluginKey, yCursorPluginKey].map((key: PluginKey) => key.get(editor.state));
  const views = editor.state.plugins.filter((plugin) => plugin.spec.headless || shared.includes(plugin)).map((plugin) => plugin.spec.view!(view));
  let before = editor.state;
  editor.on('transaction', () => {
    const previous = before;
    before = editor.state;
    views.forEach((plugin) => plugin.update?.(view, previous));
  });
  editor.on('destroy', () => views.forEach((plugin) => plugin.destroy?.()));
}
