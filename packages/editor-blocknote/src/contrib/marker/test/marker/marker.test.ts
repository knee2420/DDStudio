import { describe, expect, onTestFinished, test } from 'vitest';
import { linkDocuments, participant } from '../../../../../dev/linkDocuments';
import { contribExtensions, createEditor, type DocumentEditor, getMarkers, MARKER_KINDS, readMarkdown } from '../../../../../src/index';
import { before, rangeOf } from '../../../../../test/editMarkdown';

const extensions = contribExtensions();
const MARKDOWN = '첫날은 쉬고 둘째 날에 움직인다.\n\n같다 같다\n';

const open = (markdown = MARKDOWN) => {
  const editor = createEditor({ markdown, extensions });
  onTestFinished(() => editor.destroy());
  return editor;
};

/** 같은 문서를 고치는 사람과 에이전트 */
const openTogether = (markdown = MARKDOWN) => {
  const [person, agent] = [participant('사람', '#1a7f3c'), participant('에이전트', '#6a00f5')];
  const first = createEditor({ markdown, extensions, collaboration: person });
  linkDocuments(person, agent);
  const second = createEditor({ markdown: '', extensions, collaboration: agent });
  onTestFinished(() => [first, second].forEach((editor) => editor.destroy()));
  return [first, second] as const;
};

const textsOf = (editor: DocumentEditor) => getMarkers(editor).map(({ ranges }) => ranges.map(({ from, to }) => editor.state.doc.textBetween(from, to, '|')).join('/'));
const nodesOf = (editor: DocumentEditor) => getMarkers(editor).flatMap(({ ranges }) => ranges.map(({ from }) => {
    const node = editor.state.doc.nodeAt(from)!;
    // 블록은 blockContainer 안의 첫 노드가 종류다
    return (node.type.name === 'blockContainer' ? node.firstChild! : node).type.name;
  }));
/** 되돌리기는 0.5초 안에 한 일을 하나로 묶는다. 따로 되돌릴 수 있게 나눈다 */
const pause = () => new Promise((resolve) => setTimeout(resolve, 550));

test('종류마다 페이지가 하나씩 있다', () => {
  const pages = Object.keys(import.meta.glob('../*/demo.ts')).map((path) => path.split('/').at(-2));
  expect(pages).toEqual(expect.arrayContaining([...MARKER_KINDS]));
});

describe('달고, 고치고, 뗀다', () => {
  test('번호는 차례로 붙고 파일은 그대로다', () => {
    const editor = open();
    expect(editor.commands.addMarker({ id: 'a', at: { quote: '둘째 날' }, kind: 'evidence', title: '근거' })).toBe(true);
    editor.commands.addMarker({ at: rangeOf(editor, '첫날') });
    expect(getMarkers(editor).map(({ number, kind, title }) => [number, kind, title])).toEqual([[2, 'note', ''], [1, 'evidence', '근거']]);
    expect(textsOf(editor)).toEqual(['첫날', '둘째 날']);

    editor.commands.updateMarker('a', { kind: 'warning', text: '비가 온다' });
    expect(getMarkers(editor)[1]).toMatchObject({ number: 1, kind: 'warning', title: '근거', text: '비가 온다' });
    editor.commands.removeMarker('a');
    expect(textsOf(editor)).toEqual(['첫날']);
    expect(readMarkdown(editor)).toBe(MARKDOWN);
  });

  test('대상이 없거나 여럿이면, 없는 것을 고치거나 떼려고 하면 하지 않는다', () => {
    const editor = open();
    expect(editor.commands.addMarker({ at: { quote: '없는 글' } })).toBe(false);
    expect(editor.commands.addMarker({ at: { quote: '같다' } })).toBe(false);
    expect(editor.commands.updateMarker('없음', { title: '제목' })).toBe(false);
    expect(editor.commands.removeMarker('없음')).toBe(false);
    expect(getMarkers(editor)).toEqual([]);
  });
});

describe('Marker는 대상에 붙는다', () => {
  test('블록, 문장 안의 이미지, 본문 밖의 화면', () => {
    const editor = open('> 인용\n\n글 ![그림](a.png) 글\n\n---\n');
    editor.commands.addMarker({ at: { node: 'quote' } });
    editor.commands.addMarker({ at: { node: 'divider' } });
    editor.commands.addMarker({ at: { quote: '\ufffc' } });
    editor.commands.addMarker({ at: { view: 'outline' } });
    expect(nodesOf(editor)).toEqual(['quote', 'inlineImage', 'divider']);
    expect(getMarkers(editor)[0]).toMatchObject({ view: 'outline', ranges: [] });
  });

  test('이어진 블록 여럿이면 번호 하나로 블록마다, 여러 문단의 글자면 문단마다 표시한다', () => {
    const editor = open('# 제목\n\n하나\n\n둘\n');
    editor.commands.addMarker({ at: { heading: '제목' } });
    expect(textsOf(editor)).toEqual(['제목/하나/둘']);
    editor.commands.removeMarker(getMarkers(editor)[0].id);
    editor.commands.addMarker({ at: { from: before(editor, '하나'), to: rangeOf(editor, '둘').to } });
    expect(textsOf(editor)).toEqual(['하나/둘']);
  });

  test('앞뒤에 쓴 글은 넣지 않고, 안을 고치면 따라간다', () => {
    const editor = open();
    editor.commands.addMarker({ at: { quote: '둘째 날' } });
    const [{ from, to }] = getMarkers(editor)[0].ranges;
    const write = (at: number, text: string) => editor.commands.insertContentAt(at, { type: 'text', text });
    write(to, '뒤');
    write(from, '앞');
    write(from + 2, '!');
    expect(textsOf(editor)).toEqual(['둘!째 날']);
  });

  test('가리키는 내용을 읽고 바꾼다. 바꾼 내용에 그대로 붙어 있다', () => {
    const editor = open('> 인용\n\n**첫날**은 쉰다.\n');
    editor.commands.addMarker({ at: { node: 'quote' } });
    editor.commands.addMarker({ at: { quote: '첫날' } });
    const at = (index: number) => getMarkers(editor)[index].ranges[0];
    expect([readMarkdown(editor, at(0)), readMarkdown(editor, at(1))]).toEqual(['> 인용\n', '**첫날**']);
    editor.commands.replaceMarkdown({ at: at(0), markdown: '- 목록' });
    editor.commands.replaceMarkdown({ at: at(1), markdown: '도착한 날' });
    expect(readMarkdown(editor)).toBe('- 목록\n\n도착한 날은 쉰다.\n');
    expect(textsOf(editor)).toEqual(['목록', '도착한 날']);
  });

  test('블록의 종류를 바꾸거나 옮겨도 남고, 지우면 사라진다', () => {
    const editor = open('하나\n\n둘\n\n셋\n');
    editor.commands.addMarker({ at: { node: 'paragraph', quote: '하나' } });
    editor.commands.addMarker({ at: { quote: '둘' } });
    editor.commands.setTextSelection(before(editor, '하나'));
    editor.updateBlock(editor.document[0], { type: 'heading', props: { level: 2 } });
    expect(nodesOf(editor)[0]).toBe('heading');
    editor.moveBlocksDown();
    expect(readMarkdown(editor)).toBe('둘\n\n## 하나\n\n셋\n');
    expect(textsOf(editor)).toEqual(['둘', '하나']);
    editor.removeBlocks([editor.getTextCursorPosition().block]);
    expect(textsOf(editor)).toEqual(['둘']);
  });
});

describe('함께 고치면 모두가 같은 것을 본다', () => {
  test('누구나 달고, 고치고, 뗀다. 단 사람의 이름이 남는다', () => {
    const [person, agent] = openTogether();
    person.commands.addMarker({ id: 'a', at: { quote: '둘째 날' }, title: '확인' });
    agent.commands.addMarker({ id: 'b', at: { node: 'paragraph', quote: '첫날은' } });
    expect(getMarkers(agent)).toEqual(getMarkers(person));
    expect(getMarkers(person).map(({ number, author }) => [number, author])).toEqual([[2, '에이전트'], [1, '사람']]);
    agent.commands.updateMarker('a', { title: '확인함' });
    expect(getMarkers(person)[1].title).toBe('확인함');
    person.commands.removeMarker('b');
    expect(textsOf(agent)).toEqual(['둘째 날']);
  });

  test('다른 참여자가 둘레나 대상을 고쳐도, 옮기거나 종류를 바꿔도 따라간다', () => {
    const [person, agent] = openTogether();
    person.commands.addMarker({ at: { quote: '둘째 날' } });
    person.commands.addMarker({ at: { node: 'paragraph', quote: '첫날은' } });
    agent.commands.updateMarkdown(`# 새 제목\n\n${MARKDOWN.replace('첫날은', '도착한 날은')}`);
    expect(textsOf(person)).toEqual(['도착한 날은 쉬고 둘째 날에 움직인다.', '둘째 날']);

    agent.commands.setTextSelection(before(agent, '도착한'));
    agent.updateBlock(agent.document[1], { type: 'heading', props: { level: 3 } });
    agent.moveBlocksUp();
    expect(nodesOf(person)[0]).toBe('heading');
    agent.commands.replaceMarkdown({ at: getMarkers(agent)[1].ranges[0], markdown: '마지막 날' });
    expect(textsOf(agent)).toEqual(['도착한 날은 쉬고 마지막 날에 움직인다.', '마지막 날']);
    expect(getMarkers(person)).toEqual(getMarkers(agent));
  });

  test('첫 블록 앞에 글을 넣어도 그 블록에 남는다', () => {
    const [person, agent] = openTogether();
    person.commands.addMarker({ at: { node: 'paragraph', quote: '첫날은' } });
    agent.insertBlocks([{ type: 'paragraph', content: '새 문단' }], agent.document[0], 'before');
    expect(textsOf(person)).toEqual(['첫날은 쉬고 둘째 날에 움직인다.']);
  });

  test('대상을 지우면 사라지고, 되돌리면 모두에게 돌아온다', async () => {
    const [person, agent] = openTogether();
    person.commands.addMarker({ at: { quote: '둘째 날' } });
    person.commands.addMarker({ at: { node: 'paragraph', quote: '같다' } });
    const before = textsOf(person);
    await pause();
    person.commands.updateMarkdown('첫날은 쉬고 움직인다.\n');
    expect([textsOf(person), textsOf(agent)]).toEqual([[], []]);
    for (let i = 0; i < 2; i += 1) {
      person.undo();
      expect([textsOf(person), textsOf(agent)]).toEqual([before, before]);
      person.redo();
      expect([textsOf(person), textsOf(agent)]).toEqual([[], []]);
    }
  });

  test('단 것과 고친 것도 되돌린다. 남이 단 것은 되돌리지 않는다', async () => {
    const [person, agent] = openTogether();
    person.commands.addMarker({ id: 'a', at: { quote: '둘째 날' }, title: '처음' });
    await pause();
    person.commands.updateMarker('a', { title: '나중' });
    agent.commands.addMarker({ id: 'b', at: { quote: '첫날은' } });
    person.undo();
    expect(getMarkers(agent).map(({ title }) => title)).toEqual(['', '처음']);
    person.undo();
    expect(textsOf(agent)).toEqual(['첫날은']);
    person.redo();
    expect(textsOf(agent)).toEqual(['첫날은', '둘째 날']);
  });

  test('옮긴 블록을 되돌리고 다시 해도 남는다', async () => {
    const [person, agent] = openTogether('하나\n\n둘\n');
    person.commands.addMarker({ at: { node: 'paragraph', quote: '하나' } });
    await pause();
    person.commands.setTextSelection(before(person, '하나'));
    person.moveBlocksDown();
    for (const step of ['undo', 'redo', 'undo'] as const) {
      person[step]();
      expect([textsOf(person), textsOf(agent)]).toEqual([['하나'], ['하나']]);
    }
  });

  test('나중에 들어온 참여자도 이미 있던 것을 본다', () => {
    const [person, late] = [participant('사람', '#1a7f3c'), participant('나중', '#6a00f5')];
    const first = createEditor({ markdown: MARKDOWN, extensions, collaboration: person });
    first.commands.addMarker({ at: { quote: '둘째 날' }, title: '확인' });
    linkDocuments(person, late);
    const second = createEditor({ markdown: '', extensions, collaboration: late });
    onTestFinished(() => [first, second].forEach((editor) => editor.destroy()));
    expect(getMarkers(second)).toEqual(getMarkers(first));
  });
});
