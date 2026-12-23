import { recreateTransform } from '@fellow/prosemirror-recreate-transform';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { Server } from '@hocuspocus/server';
import { EditorState } from '@tiptap/pm/state';
import { replaceAll, search, SearchQuery, setSearchState } from 'prosemirror-search';
import { builders } from 'prosemirror-test-builder';
import { findParentNodeOfType } from 'prosemirror-utils';
import { expect, onTestFinished, test } from 'vitest';
import { Doc } from 'yjs';
import { contribExtensions, createEditor } from '../src/index';

// 골라 둔 라이브러리가 우리 편집기의 스키마와 함께 도는지 본다. 기능으로 만들면 그 기능의 테스트로 옮긴다.
const open = (markdown: string) => {
  const editor = createEditor({ markdown, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  return editor;
};

test('prosemirror-search: 찾아서 모두 바꾼다', () => {
  let state = EditorState.create({ doc: open('# 봄 계획\n\n봄에 시작한다\n').state.doc, plugins: [search()] });
  state = state.apply(setSearchState(state.tr, new SearchQuery({ search: '봄', replace: '가을' })));
  replaceAll(state, (tr) => (state = state.apply(tr)));
  expect(state.doc.textContent).toBe('가을 계획가을에 시작한다');
});

test('recreate-transform: 두 문서의 차이를 편집 단계로 만든다', () => {
  const before = open('# 제목\n\n하나 둘\n\n:::callout {type="note"}\n\n메모\n\n:::\n').state.doc;
  const after = open('# 새 제목\n\n하나 **둘** 셋\n\n:::callout {type="note"}\n\n고친 메모\n\n:::\n').state.doc;
  const transform = recreateTransform(before, before.type.schema.nodeFromJSON(after.toJSON()), { wordDiffs: true });
  expect(transform.steps.length).toBeGreaterThan(1);
  expect(transform.doc.toJSON()).toEqual(after.toJSON());
});

test('prosemirror-utils: 감싸는 블록을 찾는다', () => {
  const editor = open('- 항목\n');
  editor.commands.setTextSelection(4);
  expect(findParentNodeOfType(editor.schema.nodes['listItem']!)(editor.state.selection)?.node.textContent).toBe('항목');
});

test('prosemirror-test-builder: 우리 스키마로 문서를 만든다', () => {
  const { schema, state } = open('## 제목\n');
  const { doc, heading } = builders(schema) as Record<string, (...args: unknown[]) => typeof state.doc>;
  expect(doc!(heading!({ level: 2 }, '제목')).textContent).toBe(state.doc.textContent);
});

test('Hocuspocus: 서버를 거쳐 두 문서가 같아진다', async () => {
  const server = new Server({ port: 0, address: '127.0.0.1', quiet: true, stopOnSignals: false });
  await server.listen();
  const connect = () => {
    const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${server.address.port}` });
    const document = new Doc();
    const provider = new HocuspocusProvider({ websocketProvider, name: 'note', document });
    provider.attach();
    return { document, close: () => (provider.destroy(), websocketProvider.destroy()) };
  };
  const [first, second] = [connect(), connect()];
  onTestFinished(async () => {
    first.close();
    second.close();
    await server.destroy();
  });
  first.document.getText('t').insert(0, '함께');
  await expect.poll(() => second.document.getText('t').toString(), { timeout: 5000 }).toBe('함께');
});
