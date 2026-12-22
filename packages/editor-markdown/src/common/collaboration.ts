import { Extension, type AnyExtension, type Editor, type EditorOptions, type JSONContent } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import type { Schema } from '@tiptap/pm/model';
import { Plugin, type PluginKey, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { prosemirrorJSONToYXmlFragment, yCursorPluginKey, ySyncPluginKey, yUndoPluginKey, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import type { Awareness } from 'y-protocols/awareness';
import type { Doc } from 'yjs';

/**
 * 함께 고치기. 사람과 에이전트가 저마다 편집기와 Y.Doc을 하나씩 갖고, 앱이 그 사이의 변경을 주고받는다.
 * 되돌리기는 자기가 고친 것만 되돌린다.
 */
export interface CollaborationSession {
  /** 이 참여자의 문서. 비어 있으면 편집기의 처음 내용으로 채운다. 다른 참여자의 내용은 편집기를 만들기 전에 받아 둔다 */
  document: Doc;
  /** 커서 자리와 이름을 알리는 통로 */
  awareness: Awareness;
  /** 다른 참여자의 화면에서 커서에 붙는 이름과 색 (`#rrggbb`) */
  user: { name: string; color: string };
}

export const collaborationExtensions = ({ document, awareness, user }: CollaborationSession): AnyExtension[] => [
  SharedDocument.configure({ document }),
  SharedContent.configure({ document }),
  CollaborationCaret.configure({ provider: { awareness }, user }),
];

/**
 * 이 편집기가 모르는 블록(더 새로운 버전이 넣은 것 등)을 지우지 않게 하는 설정. 켜지 않으면 문서를 여는 것만으로 모두에게서 지워진다.
 * 그런 내용이 있는 동안 Tiptap은 고치기와 보내기를 멈추고, 없어지면 다시 시작한다
 */
export const keepUnknownContent: Partial<EditorOptions> = {
  enableContentCheck: true,
  // Tiptap의 기본 처리는 오류를 던진다. 우리는 hasUnknownContent로 알린다
  onContentError: () => undefined,
};

/** 함께 고치는 문서에 이 편집기가 모르는 내용이 있어서 고치기를 멈췄는지. 그동안의 명령은 문서를 바꾸지 않는다 */
export const hasUnknownContent = (editor: Editor): boolean => Boolean(ySyncPluginKey.getState(editor.state)?.binding.invalidContentError);

/** 이 편집기로 고치는 참여자의 이름. 혼자 쓰는 편집기면 null */
export const participantName = (editor: Editor): string | null =>
  editor.extensionManager.extensions.find(({ name }) => name === CollaborationCaret.name)?.options.user.name ?? null;

const FIELD = 'default';

const SharedDocument = Collaboration.extend({
  addProseMirrorPlugins() {
    return [...this.parent!(), shareFrontmatter(this.options.document as Doc)];
  },
}).configure({ field: FIELD });

/** 처음 내용을 함께 고치는 문서에 맞춘다. Markdown을 읽은 뒤에 해야 해서 DocumentMarkdown보다 뒤에 둔다 */
const SharedContent = Extension.create<{ document: Doc }>({
  name: 'sharedContent',
  onBeforeCreate() {
    const { document } = this.options;
    const fragment = document.getXmlFragment(FIELD);
    const attributes = document.getMap<string>('attributes');
    const { options, schema } = this.editor;
    if (fragment.length === 0) {
      const initial = options.content as JSONContent;
      document.transact(() => {
        prosemirrorJSONToYXmlFragment(schema, initial, fragment);
        attributes.set('frontmatter', initial.attrs?.frontmatter ?? '');
      });
    }
    const shared = { ...yXmlFragmentToProsemirrorJSON(fragment), attrs: { frontmatter: attributes.get('frontmatter') ?? '' } };
    // 모르는 내용이 있으면 빈 문서로 시작한다. 보일 수 있는 것은 공동 편집 플러그인이 채운다
    options.content = fits(schema, shared) ? shared : { ...shared, content: [{ type: 'paragraph' }] };
  },
});

function fits(schema: Schema, content: JSONContent): boolean {
  try {
    schema.nodeFromJSON(content).check();
    return true;
  } catch {
    return false;
  }
}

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

/**
 * 화면 없는 편집기(에이전트)를 잇는다.
 * 공동 편집 플러그인은 화면이 붙어야 돌기 시작하므로, 그 플러그인들이 쓰는 만큼만 화면을 흉내 낸다.
 * 다른 플러그인도 `headless: true`를 적으면 함께 켠다.
 */
export function joinWithoutView(editor: Editor, { awareness, user }: CollaborationSession): void {
  const view = {
    get state() {
      return editor.state;
    },
    dispatch: (transaction: Transaction) => editor.view.dispatch(transaction),
    hasFocus: () => true,
    isDestroyed: false,
    root: {},
    dom: Object.assign(new EventTarget(), { ownerDocument: { getSelection: () => null } }),
  } as unknown as EditorView;

  awareness.setLocalStateField('user', user);
  const plugins = [...[ySyncPluginKey, yUndoPluginKey, yCursorPluginKey].map((key: PluginKey) => key.get(editor.state)!), ...editor.state.plugins.filter(({ spec }) => spec.headless)];
  const views = plugins.map((plugin) => plugin.spec.view!(view));
  let before = editor.state;
  editor.on('transaction', () => {
    const previous = before;
    before = editor.state;
    views.forEach((plugin) => plugin.update?.(view, previous));
  });
  editor.on('destroy', () => views.forEach((plugin) => plugin.destroy?.()));
}
