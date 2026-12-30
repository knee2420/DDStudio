import { describe, expect, it } from 'vitest';
import { Emitter } from '../../src/base/common/event';
import type { IDocumentWriting } from '../../src/editor/common/documentWriting';
import { EditSession } from '../../src/sessions/contrib/inlineWriting/browser/editSession';
import { continuePrompt, readEditAnswer } from '../../src/sessions/contrib/inlineWriting/common/prompts';

/** 글자 하나하나가 자리인 편집기 */
function fakeWriting(text: string, selected: string) {
  const doc = { text };
  const from = text.indexOf(selected);
  const writing = {
    onDidMove: new Emitter<void>().event,
    selected: () => ({ from, to: from + selected.length }),
    read: (range) => doc.text.slice(range.from, range.to),
    around: (range) => ({ before: doc.text.slice(0, range.from), after: doc.text.slice(range.to) }),
    replace: (range, markdown) => {
      doc.text = doc.text.slice(0, range.from) + markdown + doc.text.slice(range.to);
      return { from: range.from, to: range.from + markdown.length };
    },
  } as Partial<IDocumentWriting> as IDocumentWriting;
  return { doc, writing };
}

describe('고른 글 고치기', () => {
  it('답을 바로 넣고, 빼고, 다시 넣는다', async () => {
    const { doc, writing } = fakeWriting('하나 둘 셋', '둘');
    const told: boolean[] = [];
    const edit = new EditSession(writing, async ({ selected, before, after }) => ({ text: `${before.trim()}+${selected}+${after.trim()}`, changes: [] }), (_, isApplied) => told.push(isApplied));
    edit.open();
    await edit.run('늘려');
    expect(doc.text).toBe('하나 하나+둘+셋 셋');
    edit.revert();
    expect(doc.text).toBe('하나 둘 셋');
    edit.apply();
    expect(doc.text).toBe('하나 하나+둘+셋 셋');
    expect(told).toEqual([true, false, true]);
  });
  it('다시 시키면 처음 글에서 시작하고, 앞의 답도 알린다', async () => {
    const { doc, writing } = fakeWriting('하나 둘', '둘');
    const asked: (string | null)[] = [];
    const edit = new EditSession(writing, async ({ selected, previous }) => (asked.push(selected, previous), { text: `답${asked.length}`, changes: [] }));
    edit.open();
    await edit.run('가');
    await edit.run('나');
    expect(asked).toEqual(['둘', null, '둘', '답2']);
    expect(doc.text).toBe('하나 답4');
  });
  it('그사이 사람이 고친 글은 덮지 않는다', async () => {
    const { doc, writing } = fakeWriting('하나 둘', '둘');
    const edit = new EditSession(writing, async () => ((doc.text = '사람이 고침'), { text: '답', changes: [] }));
    edit.open();
    await edit.run('가');
    expect(doc.text).toBe('사람이 고침');
    expect(edit.state.get()?.step).toMatchObject({ kind: 'failed', error: { code: 'conflict' } });
  });
  it('멈추면 늦은 답은 버리고 다시 시킬 수 있다', async () => {
    const { doc, writing } = fakeWriting('하나 둘', '둘');
    let answer: (value: { text: string; changes: [] }) => void = () => {};
    const edit = new EditSession(writing, () => new Promise((resolve) => (answer = resolve)));
    edit.open();
    const running = edit.run('가');
    edit.stop();
    answer({ text: '늦음', changes: [] });
    await running;
    expect(doc.text).toBe('하나 둘');
    expect(edit.state.get()?.step.kind).toBe('asking');
  });
});

it('정해진 모양이 아닌 답은 전체를 고친 글로 본다', () => {
  expect(readEditAnswer('```json\n{"text":"가","changes":[{"what":"말투"}]}\n```')).toEqual({ text: '가', changes: [{ what: '말투', why: '' }] });
  expect(readEditAnswer('집합 {1, 2}은')).toEqual({ text: '집합 {1, 2}은', changes: [] });
  expect(readEditAnswer(' ')).toBeNull();
});

it('이어 쓸 때는 커서에서 가까운 글만 보낸다', () => {
  const prompt = continuePrompt({ before: `${'가'.repeat(9000)}끝`, after: '', blockBefore: '', blockAfter: '', heading: '배경' }, { title: '글', materials: [{ title: '조사', text: '두 배' }] }, null);
  expect(prompt).toContain('<참고 자료>\n조사\n두 배');
  expect(prompt).toContain('끝\n</커서 앞>');
  expect(prompt.length).toBeLessThan(6300);
  expect(prompt).not.toContain('다듬기');
});
