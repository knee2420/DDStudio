import { expect, test } from 'vitest';
import { contribExtensions, createEditor, type DocumentEditor, findRanges } from '../src/index';

/** 명령마다 실제로 할 수 있는 상황 하나. [처음 글, 커서를 둘 글자(뒤에 |를 붙이면 글자 끝), 인자] */
const CASES: Record<string, [markdown: string, cursor: string, ...args: unknown[]]> = {
  replaceMarkdown: ['하나\n', '하나', { at: { quote: '하나' }, markdown: '둘' }],
  updateMarkdown: ['하나\n', '하나', '둘\n'],
  setColumnWidths: [':::columns\n\n:::column\n\n하나\n\n:::\n\n:::column\n\n둘\n\n:::\n\n:::\n', '하나', { widths: [30, 70] }],
  wrapInColumns: ['하나\n', '하나', 2],
  addTab: [':::tabs\n\n:::tab {title="1"}\n\n하나\n\n:::\n\n:::\n', '하나'],
  removeTab: [':::tabs\n\n:::tab {title="1"}\n\n하나\n\n:::\n\n:::tab {title="2"}\n\n둘\n\n:::\n\n:::\n', '하나'],
  renameTab: [':::tabs\n\n:::tab {title="1"}\n\n하나\n\n:::\n\n:::\n', '하나', { title: '새 이름' }],
  addFootnote: ['하나\n', '하나'],
  editTable: ['| 하나 | 둘 |\n| --- | --- |\n| 셋 | 넷 |\n', '하나', { changes: [{ action: 'setCell', row: 1, col: 0, content: '다섯' }] }],
  wrapInSyncedSource: ['하나\n', '하나', 'one'],
  unwrapSyncedSource: [':::syncedSource {#one}\n\n하나\n\n:::\n', '하나', 'one'],
  setProperties: ['하나\n', '하나', { title: '제목' }],
  addProperty: ['하나\n', '하나', { name: 'title', kind: 'text' }],
  renameProperty: ['---\ntitle: 하나\n---\n\n하나\n', '하나', { from: 'title', to: 'name' }],
  moveProperty: ['---\na: 1\nb: 2\n---\n\n하나\n', '하나', { from: 'b', to: 'a' }],
  addMarker: ['하나\n', '하나', { at: { quote: '하나' } }],
  updateMarker: ['하나\n', '하나', 'marked', { text: '설명' }],
  removeMarker: ['하나\n', '하나', 'marked'],
  setSuggesting: ['하나\n', '하나', true],
  suggestReplacement: ['하나\n', '하나', { from: 3, to: 4, text: '둘' }],
  acceptSuggestion: ['하나{++둘++}\n', '하나', 'SUGGESTION'],
  rejectSuggestion: ['하나{++둘++}\n', '하나', 'SUGGESTION'],
  showInlineSuggestion: ['하나\n', '하나|', ' 둘'],
  acceptInlineSuggestion: ['하나\n', '하나|'],
  hideInlineSuggestion: ['하나\n', '하나|'],
  acceptAllSuggestions: ['하나{++둘++}\n', '하나'],
  rejectAllSuggestions: ['하나{++둘++}\n', '하나'],
};

const sources = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

test('우리 명령은 모두 아래 검사를 받는다', () => {
  const declared = Object.values(sources).flatMap((source) => [...source.matchAll(/(\w+): \([^\n]*\) => ReturnType/g)].map(([, name]) => name));
  expect(Object.keys(CASES).sort()).toEqual(declared.sort());
});

test.each(Object.entries(CASES))('%s: 할 수 있는지 묻기만 하면 아무것도 바꾸지 않는다', (name, [markdown, cursor, ...rest]) => {
  const editor = createEditor({ markdown, extensions: contribExtensions() });
  const quote = cursor.replace('|', '');
  const range = findRanges(editor, { quote })[0];
  editor.commands.setTextSelection(cursor === quote ? range.from : range.to);
  editor.commands.addMarker({ at: { quote }, id: 'marked' });
  // 받거나 숨기려면 보이는 제안이 있어야 한다
  if (/^(?:accept|hide)Inline/.test(name)) editor.commands.showInlineSuggestion(' 둘');
  const args = rest.map((arg) => (arg === 'SUGGESTION' ? firstSuggestion(editor) : arg));
  type AnyCommands = Record<string, (...args: unknown[]) => boolean>;

  editor.commands.command(({ tr, can }) => {
    const before = metaOf(tr);
    expect((can() as unknown as AnyCommands)[name](...args)).toBe(true);
    expect([tr.steps, metaOf(tr)]).toEqual([[], before]);
    return true;
  });
  // 실제로 부르면 바꾼다
  editor.commands.command(({ tr, commands }) => {
    const before = metaOf(tr);
    expect((commands as unknown as AnyCommands)[name](...args)).toBe(true);
    expect(tr.steps.length > 0 || metaOf(tr).length > before.length).toBe(true);
    return true;
  });
  editor.destroy();
});

const metaOf = (tr: object): string[] => Object.keys((tr as { meta: object }).meta);

function firstSuggestion(editor: DocumentEditor): unknown {
  let id: unknown;
  editor.state.doc.descendants((node) => void (id ??= node.marks.find(({ type }) => type.name === 'insertion')?.attrs.id));
  return id;
}
