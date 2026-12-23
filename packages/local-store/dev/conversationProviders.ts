import { findInText, rankItems, type PaletteProvider, type SearchProvider, type TreeProvider } from 'navigator';
import type { Message } from '../src/index';
import { sandbox } from './sandboxClient';

export const textOf = (message: Message) => String((message.payload as { text?: unknown } | null)?.text ?? '');

// 대화 id 뒤에 '#순번'을 붙여 메시지를 가리킨다
export const messageRef = (sessionId: string, index: number) => `${sessionId}#${index}`;
export const parseRef = (id: string) => {
  const at = id.lastIndexOf('#');
  return at < 0 ? { sessionId: id, index: null } : { sessionId: id.slice(0, at), index: Number(id.slice(at + 1)) };
};

/** 저장된 대화를 navigator에 대는 세 가지 Provider. 파일이 아닌 것도 같은 화면으로 다룬다. */
export function createConversationProviders(open: (id: string) => void) {
  const listeners = new Set<(ids?: readonly (string | null)[]) => void>();
  const changed = () => listeners.forEach((listener) => listener());

  const tree: TreeProvider = {
    async getChildren(parentId) {
      if (parentId === null) return (await sandbox.sessions()).map((session) => ({ id: session.id, label: session.title, isFolder: true }));
      return (await sandbox.messages(parentId)).map((message, index) => ({
        id: messageRef(parentId, index),
        label: textOf(message).split('\n')[0]!,
        detail: message.role,
        isFolder: false,
      }));
    },
    onDidChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getAncestors: (id) => (parseRef(id).index === null ? [] : [parseRef(id).sessionId]),
    validateName: (id, name) => (parseRef(id).index !== null ? '메시지는 이름을 바꿀 수 없습니다' : name ? null : '제목을 입력하세요'),
    async rename(id, title) {
      await sandbox.renameSession(id, title);
    },
  };

  const search: SearchProvider = {
    async search(query, signal) {
      const groups = [];
      for (const session of await sandbox.sessions()) {
        signal.throwIfAborted();
        const messages = await sandbox.messages(session.id);
        // 메시지 하나를 한 줄로 본다. line이 곧 몇 번째 메시지인지가 된다
        const matches = findInText(messages.map((message) => textOf(message).replaceAll('\n', ' ')).join('\n'), query);
        if (matches.length > 0) groups.push({ id: session.id, label: session.title, matches });
      }
      return { groups };
    },
  };

  const palette: PaletteProvider = {
    prefix: '',
    placeholder: '대화 제목 (명령은 >)',
    getItems: async (query) => rankItems(query, (await sandbox.sessions()).map(({ id, title }) => ({ id, label: title }))),
    run: (item) => open(item.id),
  };

  return { tree, search, palette, changed };
}
