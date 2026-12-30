import { createNote } from 'section-notes';
import { describe, expect, it } from 'vitest';
import { insertUnder } from '../../src/editor/common/editOperations';
import { readBlocks } from '../../src/editor/common/documentText';
import { lineOf, noteAt, placeOf, sortNotes } from '../../src/sessions/contrib/sectionNotes/common/notePlaces';
import { noteInstruction, readBulletAnswer } from '../../src/sessions/contrib/sectionNotes/common/notePrompt';
import { SectionNote } from '../../src/sessions/contrib/sectionNotes/common/noteRecords';

const quote = (exact: string) => ({ kind: 'quote' as const, exact, prefix: '', suffix: '' });
const note = (noteId: string, change: Partial<SectionNote> = {}): SectionNote => SectionNote.parse({ noteId, uri: '글.md', title: noteId, createdAt: 1, updatedAt: 1, ...change });

describe('메모의 자리', () => {
  const text = '# 글\n\n하나다.\n\n둘이다.\n';
  it('본문의 차례대로 번호가 붙고, 줄 번호를 안다', () => {
    const notes = [note('뒤', { anchor: quote('둘이다.') }), note('아래', { anchor: quote('하나다.'), isBelow: true }), note('앞', { anchor: quote('하나다.') }), note('문서')];
    expect(sortNotes('글.md', text, notes).map(({ noteId }) => noteId)).toEqual(['앞', '아래', '뒤', '문서']);
    expect(notes.map((each) => lineOf(text, each))).toEqual([5, 4, 3, null]);
  });
  it('같은 자리의 메모를 찾는다. 아래 빈 줄은 다른 자리다', () => {
    const notes = [note('a', { anchor: quote('하나다.') })];
    expect(noteAt(text, notes, { uri: '글.md', anchor: quote('하나'), isBelow: false })?.noteId).toBe('a');
    expect(noteAt(text, notes, { uri: '글.md', anchor: quote('하나다.'), isBelow: true })).toBeNull();
    expect(noteAt(text, notes, { uri: '글.md', anchor: quote('둘이다.'), isBelow: false })).toBeNull();
  });
  it('빈 줄의 메모는 지은 글이 들어가면 그 글의 메모가 된다', () => {
    const below = note('a', { anchor: quote('하나다.'), isBelow: true, revisions: [{ prompt: '', text: '둘이다.', sources: [], createdAt: 1 }] });
    expect(placeOf(text, below)).toMatchObject({ isBelow: false, anchor: { exact: '둘이다.' } });
    expect(placeOf('하나다.', below)).toMatchObject({ isBelow: true, written: null });
  });
});

it('아웃라인은 그 불릿의 맨 아래 하위로 넣는다', () => {
  const outline = JSON.stringify({ version: '1.0.0', id: 'o', title: '일', rootNodes: [{ id: 'a', text: '하나', children: [{ id: 'b', text: '둘', children: [] }] }, { id: 'c', text: '셋', children: [] }] });
  const tree = (text: string) => { const blocks = readBlocks('일.outline', text); return blocks.map(({ text: own, parentId }) => [own, blocks.find(({ nodeId }) => nodeId === parentId)?.text ?? null]); };
  expect(tree(insertUnder(outline, 'a', '- 새것\n  - 속'))).toEqual([['하나', null], ['둘', '하나'], ['새것', '하나'], ['속', '새것'], ['셋', null]]);
  expect(tree(insertUnder(outline, 'c', '- 새것'))).toEqual([['하나', null], ['둘', '하나'], ['셋', null], ['새것', '셋']]);
});

it('부탁에는 지침과 앞서 쓴 글이 들어가고, 답에서는 불릿만 읽는다', () => {
  const asked = noteInstruction({ title: 'L3 빈칸 메모', text: '- 시장 크기', revisions: [{ prompt: '', text: '앞 글', sources: [], createdAt: 1 }] }, true);
  for (const part of ['- 시장 크기', '앞 글', '[[자료 이름]]']) expect(asked).toContain(part);
  expect(readBulletAnswer('* 하나\n  * 둘\n셋')).toBe('- 하나\n  - 둘\n- 셋');
});

it('패키지가 만든 메모가 저장할 모양에 맞는다', () => {
  const made = createNote({ noteId: 'n', uri: '글.md', anchor: quote('하나'), isBelow: true, now: 1, line: 3 });
  expect(SectionNote.parse(made)).toEqual(made);
});
