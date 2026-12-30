import { expect, it } from 'vitest';
import { readBlocks } from '../dev/documentBlocks';
import { createVersionControl, type ReadDocumentBlocks, type TextBody } from '../src/index';
import { files, reviewOne, seeded } from './helpers';

const said = (before: string, after: string) => reviewOne('a.md', before, after).changes.map(({ kind, label }) => [kind, label]);
const callout = (...inside: string[]) => `:::callout {type="tip" title="알림"}\n\n${inside.join('\n\n')}\n\n:::`;
const [p1, p2, p3] = ['첫 문단은 배경을 설명한다.', '둘째 문단은 목표를 적는다.', '셋째 문단은 일정을 다룬다.'];

it('한 줄로 닫는 블록 뒤의 글을 뭉치지 않는다', () => {
  const before = `:::toc :::\n\n${p1}\n\n:::pdf {src="a.pdf"} :::\n\n${p2}\n\n${p3}\n`;
  const { changes, undo } = reviewOne('a.md', before, before.replace('배경', '이유').replace('일정', '순서'));
  expect(changes.map(({ kind }) => kind)).toEqual(['modified', 'modified']);
  expect(undo(changes[0]!.id)).toBe(before.replace('일정', '순서'));
});

it('콜아웃과 토글, 단 안은 블록마다 정한다', () => {
  const toggle = (text: string) => `<details>\n<summary>접기</summary>\n\n${text}\n\n- 하나\n\n</details>`;
  const columns = (text: string) => `:::columns\n\n:::column\n\n${text}\n\n:::\n\n:::column\n\n${p3}\n\n:::\n\n:::`;
  const make = (a: string, b: string, c: string, d: string) => `${callout(a, b)}\n\n${toggle(c)}\n\n${columns(d)}\n`;
  const [before, after] = [make(p1, p2, p1, p2), make(`${p1} 더.`, `${p2} 더.`, `${p1} 더.`, `${p2} 더.`)];
  const { changes, undo } = reviewOne('a.md', before, after);
  expect(changes.map(({ kind, label }) => [kind, label])).toEqual([p1, p2, p1, p2].map((text) => ['modified', `${text} 더.`]));
  expect(undo(changes[1]!.id)).toBe(make(`${p1} 더.`, p2, `${p1} 더.`, `${p2} 더.`));
  expect(undo(changes[3]!.id)).toBe(make(`${p1} 더.`, `${p2} 더.`, `${p1} 더.`, p2));
});

it('제목만 바뀐 콜아웃은 여는 줄만, 새로 생기거나 사라진 콜아웃은 통째로 정한다', () => {
  expect(said(`${callout(p1)}\n`, `${callout(p1).replace('알림', '주의')}\n`)).toEqual([['modified', ':::callout {type="tip" title="주의"}']]);
  const { changes, undo } = reviewOne('a.md', `${p3}\n`, `${p3}\n\n${callout(p1, p2)}\n`);
  expect(changes).toEqual([expect.objectContaining({ kind: 'added' })]);
  expect(undo(changes[0]!.id)).toBe(`${p3}\n`);
  expect(said(`${callout(p1, p2)}\n\n${p3}\n`, `${p3}\n`).map(([kind]) => kind)).toEqual(['removed']);
});

it('상위 항목이 그대로면 하위 항목만 정한다', () => {
  expect(said('- 하나\n- 둘\n', '- 하나\n  - 안쪽 가\n  - 안쪽 나\n  - 안쪽 다\n- 둘\n')).toEqual(['가', '나', '다'].map((name) => ['added', `- 안쪽 ${name}`]));
  const before = '- [ ] 하나\n  - [ ] 안쪽\n- [ ] 둘\n';
  const { changes, undo } = reviewOne('a.md', before, before.replaceAll('[ ]', '[x]'));
  expect(changes).toHaveLength(3);
  expect(undo(changes[1]!.id)).toBe('- [x] 하나\n  - [ ] 안쪽\n- [x] 둘\n');
});

it('HTML 표는 통째로 정하고 칸으로 나누지 않는다', () => {
  const table = '<table>\n<tr>\n<td colspan="2">\n\n가\n\n</td>\n</tr>\n<tr>\n<td>\n\n나\n\n</td>\n<td>\n\n다\n\n</td>\n</tr>\n</table>\n';
  const { changes, review } = reviewOne('a.md', table, table.replace('나', '라').replace('다', '마'));
  expect(changes.map(({ kind }) => kind)).toEqual(['modified']);
  expect((review.body as TextBody).rows[0]!.after).toMatchObject({ kind: 'table', label: '표' });
  expect((review.body as TextBody).rows[0]!.after!.role).toBeUndefined();
});

it('이름을 처음 듣는 블록도 넘겨받은 규칙대로 나눈다', () => {
  // `<<카드` … `>>`. 이 패키지는 이런 문법을 모른다
  const readCards = (unit: 'whole' | 'inside'): ReadDocumentBlocks => (text) => {
    const line = (from: string) => ({ start: text.indexOf(from), end: text.indexOf('\n', text.indexOf(from)) });
    return [
      { kind: '카드', label: '카드', title: '할 일', start: 0, end: text.indexOf('>>') + 2, parent: null, unit },
      { kind: 'x', ...line('첫 문단'), parent: 0, unit: 'whole' },
      { kind: 'x', ...line('둘째 문단'), parent: 0, unit: 'whole' },
    ];
  };
  const [before, after] = [`<<카드\n${p1}\n${p2}\n>>\n`, `<<카드\n${p1} 더.\n${p2} 더.\n>>\n`];
  const review = (unit: 'whole' | 'inside') => createVersionControl(undefined, { readBlocks: readCards(unit) }).review(files({ 'a.md': before }), files({ 'a.md': after })).getState().files[0]!;
  expect(review('inside').changes.map(({ label }) => label)).toEqual([`${p1} 더.`, `${p2} 더.`]);
  expect(review('inside').compose(new Set(['block:0']))).toBe(`<<카드\n${p1}\n${p2} 더.\n>>\n`);
  expect((review('inside').body as TextBody).rows[0]!.after).toMatchObject({ label: '카드', title: '할 일', part: 'open' });
  expect(review('whole').changes).toHaveLength(1);
});

it('넘겨받은 블록에 빠진 글이 있어도 잃지 않고, 블록을 넘기지 않으면 줄마다 견준다', () => {
  const holes: ReadDocumentBlocks = (text) => readBlocks(text).filter(({ parent }, at) => parent === null && at % 2 === 0);
  const [before, after] = [`${p1}\n\n${p2}\n\n${p3}\n`, `${p1}\n\n${p2} 더.\n\n${p3} 더.\n`];
  const review = createVersionControl(undefined, { readBlocks: holes }).review(files({ 'a.md': before }), files({ 'a.md': after })).getState().files[0]!;
  expect(review.changes).toHaveLength(2);
  expect(review.compose(new Set(['block:0']))).toBe(`${p1}\n\n${p2}\n\n${p3} 더.\n`);
  expect(createVersionControl().review(files({ 'a.md': before }), files({ 'a.md': after })).getState().files[0]!.body.type).toBe('text');
});

it('안쪽을 일부만 되돌려도 글이 사라지거나 겹치지 않는다', () => {
  for (let seed = 1; seed <= 250; seed += 1) {
    const random = seeded(seed);
    let count = 0;
    const text = () => `${(count += 1)}번째로 적은 이야기 ${count * 37}`;
    const inner = () => Array.from({ length: 1 + random.below(3) }, () => (random.chance(0.4) ? `- ${text()}\n  - ${text()}\n  - ${text()}` : text())).join('\n\n');
    const forms = [text, () => callout(inner()), () => `<details>\n<summary>접기 ${text()}</summary>\n\n${inner()}\n\n</details>`, () => `:::columns\n\n:::column\n\n${inner()}\n\n:::\n\n:::column\n\n${inner()}\n\n:::\n\n:::`, () => `- [ ] ${text()}\n  - [ ] ${text()}`];
    const before = Array.from({ length: 1 + random.below(4) }, () => forms[random.below(forms.length)]!()).join('\n\n') + '\n';
    const after = before
      .replace(/이야기 \d+/g, (word) => (random.chance(0.25) ? `${word} 고침` : word))
      .replace(/\n\n[^\n:<>-][^\n]*(?=\n\n)/g, (line) => (random.chance(0.15) ? '' : random.chance(0.15) ? `${line}\n\n${text()}` : line))
      .replace(/\n {2}- [^\n]*/g, (line) => (random.chance(0.2) ? '' : random.chance(0.2) ? `${line}\n  - ${text()}` : line));
    if (before === after) continue;
    const { review, changes, undo } = reviewOne('a.md', before, after);
    const rejected = new Set(changes.filter(() => random.chance(0.5)).map(({ id }) => id));
    const result = undo(...rejected);
    // 고른 쪽의 글만, 고른 만큼 남는다
    const wanted = (review.body as TextBody).rows.flatMap((row) => (row.change !== null && rejected.has(row.change) ? row.before : row.after)?.text ?? []);
    expect(result.replace(/\n+/g, '\n').trim(), `씨앗 ${seed}`).toBe(wanted.join('\n').replace(/\n+/g, '\n').trim());
    expect(review.compose(new Set()), `씨앗 ${seed}`).toBe(after);
    // 거절하지 않은 것만 남아 다시 견주어도 새 변경이 생기지 않는다
    const again = result === after ? 0 : reviewOne('a.md', result, after).changes.filter(({ id }) => id !== 'format').length;
    expect(again, `씨앗 ${seed}\n${before}\n=====\n${after}\n=====\n${result}`).toBeLessThanOrEqual(rejected.size);
  }
}, 60_000);
