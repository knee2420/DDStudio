import { describe, expect, test } from 'vitest';
import { after, before as start, rangeOf, text } from '../../editMarkdown';
import { linkDocuments, participant } from '../../../dev/linkDocuments';
import { contribExtensions, createEditor, type DocumentEditor, getMarkers, hasUnknownContent, readMarkdown, serializeMarkdown } from '../../../src/index';

const extensions = contribExtensions();
const markdownOf = (editor: DocumentEditor) => serializeMarkdown(editor.getJSON(), extensions);

function openTwo(markdown: string) {
  const sessions = [participant('사람', '#1a7f3c'), participant('에이전트', '#6a00f5')];
  const person = createEditor({ markdown, extensions, collaboration: sessions[0] });
  linkDocuments(sessions[0], sessions[1]);
  const agent = createEditor({ markdown: '', extensions, collaboration: sessions[1] });
  return { person, agent, sessions };
}

test('나중에 들어온 에이전트도 같은 문서를 받고, 서로 고친 것이 합쳐진다', () => {
  const { person, agent } = openTwo('---\ntitle: 제목\n---\n\n# 하나\n\n둘\n');
  expect(markdownOf(agent)).toBe(markdownOf(person));

  person.commands.insertContentAt(start(person, '하나'), text('사람 '));
  agent.commands.insertContentAt(after(agent, '둘'), text(' 에이전트'));
  expect(markdownOf(person)).toBe('---\ntitle: 제목\n---\n\n# 사람 하나\n\n둘 에이전트\n');
  expect(markdownOf(agent)).toBe(markdownOf(person));
});

test('되돌리기는 자기가 고친 것만 되돌린다', () => {
  const { person, agent } = openTwo('글\n');
  agent.commands.insertContentAt(after(agent, '글'), text(' 에이전트'));
  person.commands.insertContentAt(start(person, '글'), text('사람 '));
  agent.undo();
  expect(markdownOf(person)).toBe('사람 글\n');
  expect(markdownOf(agent)).toBe('사람 글\n');
});

test('속성도 함께 바뀐다', () => {
  const { person, agent } = openTwo('---\ntitle: 앞\n---\n\n글\n');
  agent.view.dispatch(agent.state.tr.setDocAttribute('frontmatter', person.state.doc.attrs.frontmatter.replace('앞', '뒤')));
  expect(markdownOf(person)).toBe('---\ntitle: 뒤\n---\n\n글\n');
});

test('본문과 속성을 함께 고치고 되돌리면 둘 다 돌아온다', () => {
  const before = '---\ntitle: 앞\n---\n\n글\n';
  const { person, agent } = openTwo(before);
  agent.commands.updateMarkdown('---\ntitle: 뒤\n---\n\n다른 글\n');
  expect(markdownOf(person)).toBe('---\ntitle: 뒤\n---\n\n다른 글\n');
  agent.undo();
  expect([markdownOf(person), markdownOf(agent)]).toEqual([before, before]);
});

test('에이전트의 이름과 커서 자리를 알린다', () => {
  const { agent, sessions } = openTwo('하나 둘\n');
  agent.commands.setTextSelection(after(agent, '하나'));
  const seen = sessions[0].awareness.getStates().get(sessions[1].document.clientID);
  expect(seen).toMatchObject({ user: { name: '에이전트', color: '#6a00f5' }, cursor: { anchor: expect.anything(), head: expect.anything() } });
});

test('사람이 제안 모드여도 에이전트가 고친 것은 제안으로 바뀌지 않는다. 에이전트의 제안은 제안으로 온다', () => {
  const { person, agent } = openTwo('하나 둘\n');
  person.commands.setSuggesting(true);
  agent.commands.insertContentAt(start(agent, '하나'), text('새 '));
  expect(markdownOf(person)).toBe('새 하나 둘\n');
  agent.commands.suggestReplacement({ ...rangeOf(agent, '하나'), text: '셋' });
  expect(markdownOf(person)).toMatch(/\{--하나--\}/);
  expect(markdownOf(person)).toMatch(/\{\+\+셋\+\+\}/);
});

test('동시에 만든 제안은 따로 수락한다', () => {
  const sessions = [participant('사람', '#1a7f3c'), participant('에이전트', '#6a00f5')];
  const person = createEditor({ markdown: '하나 둘 셋\n', extensions, collaboration: sessions[0] });
  linkDocuments(sessions[0], sessions[1])();
  const agent = createEditor({ markdown: '', extensions, collaboration: sessions[1] });
  person.commands.suggestReplacement({ ...rangeOf(person, '하나'), text: '일' });
  agent.commands.suggestReplacement({ ...rangeOf(agent, '셋'), text: '삼' });
  linkDocuments(sessions[0], sessions[1]);

  const ids = new Set<string>();
  person.state.doc.descendants((node) => node.marks.forEach((mark) => ids.add(mark.attrs.id)));
  expect(ids.size).toBe(2);
  person.commands.acceptSuggestion([...ids].find((id) => id.endsWith(':에이전트'))!);
  expect(markdownOf(person)).toMatch(/^\S*\{--하나--\}\S* 둘 삼\n$/);
});

test('에이전트의 글자 제안은 다른 참여자에게도 제안이다', () => {
  const { person, agent } = openTwo('# 제목\n\n하나 둘\n');
  agent.commands.setSuggesting(true);
  agent.commands.replaceMarkdown({ at: { heading: '제목' }, markdown: '# 제목\n\n하나 셋\n' });
  person.commands.rejectAllSuggestions();
  expect(readMarkdown(person)).toBe('# 제목\n\n하나 둘\n');
});

test('에이전트가 블록을 더하고 지우는 제안도 다른 참여자가 수락하거나 거절한다', () => {
  const before = '# 제목\n\n하나\n\n둘\n\n셋\n';
  const after = '# 제목\n\n하나\n\n## 새 제목\n\n- 새 목록\n';
  const suggest = () => {
    const { person, agent } = openTwo(before);
    agent.commands.setSuggesting(true);
    agent.commands.replaceMarkdown({ at: {}, markdown: after });
    return person;
  };
  const accepted = suggest();
  accepted.commands.acceptAllSuggestions();
  expect(readMarkdown(accepted)).toBe(after);
  const rejected = suggest();
  rejected.commands.rejectAllSuggestions();
  expect(readMarkdown(rejected)).toBe(before);
});

describe('이 편집기가 모르는 블록이 있는 문서', () => {
  const before = '---\ntitle: 앞\n---\n\n앞\n\n:::callout {type="note"}\n\n콜아웃\n\n:::\n\n뒤\n';
  /** 콜아웃이 없던 옛 버전의 에이전트가 들어온다 */
  function openWithOld(markdown: string) {
    const sessions = [participant('사람', '#1a7f3c'), participant('옛 버전', '#6a00f5')];
    const person = createEditor({ markdown, extensions, collaboration: sessions[0] });
    linkDocuments(sessions[0], sessions[1]);
    const old = createEditor({ markdown: '', extensions: extensions.filter(({ name }) => name !== 'callout'), collaboration: sessions[1] });
    return { person, old };
  }
  const removeCallout = (editor: DocumentEditor) => editor.removeBlocks(editor.document.filter(({ type }) => type === 'callout'));

  test('열거나 고치려 해도 지워지지 않고, 멈춘 것을 알 수 있다', () => {
    const { person, old } = openWithOld(before);
    expect(hasUnknownContent(old)).toBe(true);
    expect(hasUnknownContent(person)).toBe(false);
    expect(old.state.doc.textContent).toBe('앞뒤');

    old.commands.insertContentAt(3, text('옛 '));
    old.undo();
    expect(markdownOf(person)).toBe(before);
  });

  test('멈춘 동안에도 남이 고친 것을 받고, 그 블록이 없어지면 다시 고친다', () => {
    const { person, old } = openWithOld(before);
    person.commands.setProperties({ title: '새 제목' });
    person.commands.insertContentAt(3, text('맨 '));
    expect(old.state.doc.textContent).toBe('맨 앞뒤');

    removeCallout(person);
    expect(hasUnknownContent(old)).toBe(false);
    old.commands.insertContentAt(3, text('옛 '));
    expect(markdownOf(person)).toBe('---\ntitle: 새 제목\n---\n\n옛 맨 앞\n\n뒤\n');
    expect(markdownOf(old)).toBe(markdownOf(person));
  });

  test('함께 고치던 중에 모르는 블록이 들어와도 같다', () => {
    const { person, old } = openWithOld('앞\n\n뒤\n');
    person.commands.updateMarkdown(before);
    expect(hasUnknownContent(old)).toBe(true);
    old.commands.insertContentAt(3, text('옛 '));
    expect(markdownOf(person)).toBe(before);
    removeCallout(person);
    old.commands.insertContentAt(3, text('옛 '));
    expect(markdownOf(person)).toContain('옛 앞\n\n뒤\n');
  });

  test('모르는 블록만 있어도 같다', () => {
    const { person, old } = openWithOld(':::callout {type="note"}\n\n콜아웃\n\n:::\n');
    expect(hasUnknownContent(old)).toBe(true);
    old.commands.insertContentAt(3, text('옛 '));
    expect(markdownOf(person)).toBe(':::callout {type="note"}\n\n콜아웃\n\n:::\n');

    person.commands.updateMarkdown('글\n');
    expect(hasUnknownContent(old)).toBe(false);
    old.commands.insertContentAt(3, text('옛 '));
    expect(markdownOf(person)).toBe('옛 글\n');
  });

  test('모르는 블록에 단 Marker도 남는다', () => {
    const { person, old } = openWithOld(before);
    person.commands.addMarker({ at: { quote: '콜아웃' }, id: 'one' });
    old.commands.addMarker({ at: { quote: '뒤' }, id: 'two' });
    expect(getMarkers(person).map(({ id, ranges }) => [id, ranges.length])).toEqual([['one', 1], ['two', 1]]);
    const [{ from, to }] = getMarkers(person)[1].ranges;
    expect(person.state.doc.textBetween(from, to)).toBe('뒤');
  });
});
