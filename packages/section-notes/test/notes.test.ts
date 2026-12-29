import type { CommentMaterial } from 'contracts';
import { describe, expect, it } from 'vitest';
import { indentBullet, insertBullets, readBullets, removeBullets, splitBullet, visibleBullets, writeBullets } from '../src/core/bullets';
import { addRevision, addSources, createNote, fitSources, nameNote, noteInstruction, noteLines, plainNote, readBulletAnswer, readSources, refIdsOf, refToken, SectionNote, titleOf, toggleAll, toggleOne, withoutRef } from '../src/index';

const note = (noteId: string, change: Partial<SectionNote> = {}): SectionNote => SectionNote.parse({ noteId, uri: '글.md', title: noteId, createdAt: 1, updatedAt: 1, ...change });
const material = (title: string, change: Partial<CommentMaterial> = {}): CommentMaterial => ({ title, quote: '', detail: '', uri: title, sourceId: null, url: null, anchor: null, ...change });

describe('지침의 불릿', () => {
  it('읽고 쓰면 그대로다. 빈 줄만 있으면 빈 글이다', () => {
    const text = '- 하나\n  - 둘\n    - 셋\n- 넷';
    expect(writeBullets(readBullets(text))).toBe(text);
    expect(writeBullets(readBullets(''))).toBe('');
    expect(readBullets('')).toHaveLength(1);
  });
  it('Enter는 새 줄, 펼친 하위가 있으면 그 첫 줄로. 접었으면 같은 깊이로', () => {
    const bullets = readBullets('- 하나\n  - 둘');
    expect(writeBullets(splitBullet(bullets, 0, '하', '나').bullets)).toBe('- 하\n  - 나\n  - 둘');
    bullets[0]!.isFolded = true;
    expect(writeBullets(splitBullet(bullets, 0, '하', '나').bullets)).toBe('- 하\n- 나\n  - 둘');
  });
  it('Tab은 앞 줄보다 한 칸까지만', () => {
    const bullets = readBullets('- 하나\n- 둘');
    expect(writeBullets(indentBullet(indentBullet(bullets, 1, 1), 1, 1))).toBe('- 하나\n  - 둘');
    expect(writeBullets(indentBullet(bullets, 0, 1))).toBe('- 하나\n- 둘');
  });
  it('여럿을 지우면 앞 줄로 가고, 다 지우면 빈 줄이 남는다', () => {
    const bullets = readBullets('- 하나\n- 둘\n- 셋');
    const next = removeBullets(bullets, new Set([bullets[1]!.id, bullets[2]!.id]));
    expect([writeBullets(next.bullets), next.focus]).toEqual(['- 하나', bullets[0]!.id]);
    expect(removeBullets(bullets, new Set(bullets.map(({ id }) => id))).bullets).toHaveLength(1);
  });
  it('접으면 하위가 안 보이고, 놓은 줄은 빈 줄을 채운다', () => {
    const bullets = readBullets('- 하나\n  - 둘\n- 셋');
    bullets[0]!.isFolded = true;
    expect(visibleBullets(bullets).map(({ bullet }) => bullet.text)).toEqual(['하나', '셋']);
    expect(writeBullets(insertBullets(readBullets(''), 0, readBullets('- 가\n  - 나')))).toBe('- 가\n  - 나');
  });
});

describe('자료 칩', () => {
  const text = `- 표는 ${refToken('r1', '조사.md')} 참고\n- 끝`;
  it('이름만 남기거나, 하나만 뺀다', () => {
    expect(refIdsOf(text)).toEqual(['r1']);
    expect(plainNote(text)).toBe('- 표는 조사.md 참고\n- 끝');
    expect(noteLines(withoutRef(text, 'r1'))).toEqual(['표는  참고', '끝']);
  });
  it('이름은 첫 줄, 없으면 불릿 글, 없으면 줄 번호', () => {
    expect(titleOf({ text, bullet: null, line: 9 })).toBe('표는 조사.md 참고');
    expect(titleOf({ text: '', bullet: ' ', line: null })).toBe('불릿 메모');
    expect(titleOf({ text: '', bullet: null, line: 9 })).toBe('L9 빈칸 메모');
  });
});

describe('자료 체크 목록', () => {
  const own = note('n', { text: `- ${refToken('r1', '조사.md')}`, refs: { r1: material('조사.md') }, added: [material('볼트.md'), material('예시', { uri: null, url: 'https://example.com' })] });
  const library = [material('조사.md'), material('표.pdf')];
  it('겹치면 하나고, 어디 것인지로 묶고, 처음엔 모두 켜져 있다', () => {
    expect(readSources(own, library).map(({ material: { title }, group, isChecked }) => [title, group, isChecked])).toEqual([['조사.md', 'library', true], ['볼트.md', 'vault', true], ['예시', 'external', true], ['표.pdf', 'library', true]]);
  });
  it('끈 것만 기억하고, 모두 켜져 있을 때만 모두 끈다', () => {
    const excluded = toggleOne([], '표.pdf');
    const sources = readSources({ ...own, excluded }, library);
    expect(sources.filter(({ isChecked }) => !isChecked).map(({ key }) => key)).toEqual(['표.pdf']);
    expect(toggleAll(sources)).toEqual([]);
    expect(toggleAll(readSources(own, library))).toHaveLength(4);
    expect(addSources({ added: [], excluded: ['가.md'] }, [material('가.md')])).toEqual({ added: [material('가.md')], excluded: [] });
  });
});

it('부탁에는 지침과 앞서 쓴 글이 들어가고, 답에서는 불릿만 읽는다', () => {
  const asked = noteInstruction({ title: 'L3 빈칸 메모', text: '- 시장 크기', revisions: [{ prompt: '', text: '앞 글', sources: [], createdAt: 1 }] }, true);
  for (const part of ['- 시장 크기', '앞 글', '[[자료 이름]]']) expect(asked).toContain(part);
  expect(readBulletAnswer('* 하나\n  * 둘\n셋')).toBe('- 하나\n  - 둘\n- 셋');
});

describe('메모 하나', () => {
  const fresh = createNote({ noteId: 'n', uri: '글.md', anchor: null, isBelow: true, now: 1, line: 9 });
  it('저장할 때 적은 첫 줄이나 더한 자료가 이름이 된다', () => {
    expect(fresh.title).toBe('L9 빈칸 메모');
    expect(nameNote(fresh)).toBe(fresh);
    expect(nameNote({ ...fresh, added: [material('조사.md')] }).title).toBe('조사.md');
    expect(nameNote({ ...fresh, text: '- 시장 크기', added: [material('조사.md')] }).title).toBe('시장 크기');
  });
  it('다듬은 제안은 앞 기록을 바꾼다', () => {
    const once = addRevision(fresh, { text: '처음', sources: ['조사'], now: 2 });
    expect(addRevision(once, { text: '다시', sources: [], now: 3 }).revisions.map(({ text }) => text)).toEqual(['처음', '다시']);
    expect(addRevision(once, { text: '다듬음', sources: [], now: 3, isRefined: true }).revisions.map(({ text }) => text)).toEqual(['다듬음']);
  });
  it('자료는 앞에서부터 담기는 만큼만 건넨다', () => {
    const read = ['가'.repeat(4), '나'.repeat(4), '다'.repeat(4)].map((text) => ({ text }));
    expect(fitSources(read, 9)).toEqual({ given: read.slice(0, 2), left: 1 });
  });
});
