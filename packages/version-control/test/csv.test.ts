import { expect, it } from 'vitest';
import { createVersionControl, type CsvBody, type CsvCell } from '../src/index';
import { files, reviewOne, seeded } from './helpers';

const BEFORE = '이름,역할,시간\n하늘,기획,10\n지니,"디자인, 검수",8\n바다,개발,20\n';
const kinds = (before: string, after: string) => reviewOne('a.csv', before, after).changes.map(({ kind, target, label }) => [kind, target, label]);

it('행마다, 열마다 따로 정한다', () => {
  const after = '이름,역할,시간,비고\n하늘,기획,12,\n지니,"디자인, 검수",8,휴가\n노을,운영,5,새로 옴\n';
  const { review, changes, undo } = reviewOne('a.csv', BEFORE, after);
  expect(review.body.type).toBe('csv');
  expect(changes.map(({ kind, target }) => [kind, target])).toEqual([['added', 'column'], ['modified', 'row'], ['removed', 'row'], ['added', 'row']]);
  const [column, hours, gone, fresh] = changes.map((change) => change.id) as [string, string, string, string];
  expect(undo(column)).toBe('이름,역할,시간\n하늘,기획,12\n지니,"디자인, 검수",8\n노을,운영,5\n');
  expect(undo(hours)).toBe(after.replace('12', '10'));
  expect(undo(gone)).toBe(after.replace('노을', '바다,개발,20,\n노을'));
  expect(undo(fresh, column)).toBe('이름,역할,시간\n하늘,기획,12\n지니,"디자인, 검수",8\n');
});

it('제목만 고치면 열 하나의 수정이고, 앞에 행을 넣으면 추가 하나다', () => {
  expect(kinds(BEFORE, BEFORE.replace('시간', '주당 시간'))).toEqual([['modified', 'column', '주당 시간']]);
  expect(kinds(BEFORE, BEFORE.replace('하늘', '노을,운영,5\n하늘'))).toEqual([['added', 'row', '노을 · 운영 · 5']]);
});

it('비슷한 행 사이에서 하나를 지우면 이름이 같은 행은 그대로 둔다', () => {
  expect(kinds('번호,값,말\n1,가,나\n2,가,나\n3,가,나\n', '번호,값,말\n1,가,나\n3,가,다\n')).toEqual([['removed', 'row', '2 · 가 · 나'], ['modified', 'row', '3 · 가 · 다']]);
});

it('칸 안의 줄바꿈과 따옴표를 지키고, 적는 방식만 바뀐 것은 서식이다', () => {
  const quoted = '이름,말\n하늘,"그가 ""좋다""고\n했다"\n';
  const { review, undo, changes } = reviewOne('a.csv', quoted, `${quoted}지니,네\n`);
  expect(changes).toHaveLength(1);
  expect(undo(changes[0]!.id)).toBe(quoted);
  expect(review.lines).toEqual([{ change: changes[0]!.id, side: 'after', line: 4 }]);
  expect(kinds('a,b\n1,2\n', 'a,b\r\n1,"2"\r\n')).toEqual([['format', 'format', 'LF → CRLF']]);
});

it('칸 수가 어긋나거나 구분 글자가 달라지면 글로 견준다', () => {
  for (const after of ['이름,역할\n하늘,기획,10\n', '이름;역할;시간\n하늘;기획;10\n', '이름,역할,시간\n"하늘,기획,10\n']) expect(reviewOne('a.csv', BEFORE, after).review.body.type, after).toBe('text');
  expect(reviewOne('a.tsv', 'a\tb\n1,5\t2\n', 'a\tb\n1,5\t3\n').review.body.type).toBe('csv');
  expect(reviewOne('a.csv', 'a;b\n1,5;2\n', 'a;b\n1,5;3\n').review.body.type).toBe('csv');
});

it('새 파일과 이유, 병합도 다른 형식과 같이 된다', () => {
  const vc = createVersionControl();
  const added = vc.review([], files({ 'a.csv': BEFORE })).getState().files[0]!;
  expect(added.changes.map((change) => change.id)).toEqual(['file']);
  expect(added.body).toMatchObject({ type: 'csv', rows: [{ cells: [{ after: '하늘' }, {}, {}] }, {}, {}] });
  expect(reviewOne('a.csv', BEFORE, BEFORE.replace('10', '12'), { annotations: [{ path: 'a.csv', anchor: '하늘', reason: '늘렸다' }] }).changes[0]!.reason).toBe('늘렸다');

  const far = `${BEFORE}가,나,1\n다,라,2\n마,바,3\n`;
  expect(vc.merge('a.csv', far, far.replace('10', '11'), far.replace('3\n', '4\n')).text).toBe(far.replace('10', '11').replace('3\n', '4\n'));
  // 줄로는 합쳐져도 칸 수가 어긋나면 사람이 정한다
  const merge = vc.merge('a.csv', 'a,b\n1,2\n', 'a,b\n1,2\n3,4\n', 'a,b\n1,2\n');
  expect(merge.text).toBe('a,b\n1,2\n3,4\n');
  expect(merge.isValid('a,b\n1,2,3\n')).toBe(false);
  expect(vc.merge('a.tsv', 'a\tb\n1,5\t2\n', 'a\tb\n1,5\t3\n', 'a\tb\n1,5\t2\n').text).toBe('a\tb\n1,5\t3\n');
});

it('무엇을 되돌려도 칸 수가 맞고, 모두 되돌리면 원래 글이다', () => {
  for (let seed = 1; seed <= 500; seed += 1) {
    const random = seeded(seed);
    const value = () => ['가', '나', '"다, 라"', '1', '', '"마""바"'][random.below(6)]!;
    const table = (names: string[], rows: string[]) => [names.join(','), ...rows.map((name) => [name, ...names.slice(1).map(value)].join(','))].join(random.chance(0.2) ? '\r\n' : '\n') + (random.chance(0.8) ? '\n' : '');
    const some = (items: string[]) => items.filter(() => random.chance(0.75));
    const before = table(['번호', ...some(['a', 'b', 'c'])], some(['1', '2', '3', '4', '5']));
    const after = table(['번호', ...some(['a', 'x', 'b', 'c'])], some(['1', '9', '2', '3', '4', '5']));
    if (before === after) continue;
    const { review, changes } = reviewOne('a.csv', before, after);
    expect(review.body.type).toBe('csv');
    const rejected = new Set(changes.filter(() => random.chance(0.5)).map((change) => change.id));
    const partial = review.compose(rejected) as string;
    // 남은 변경을 다시 견주면 거절하지 않은 행과 열의 이름이 그대로 있다
    const parsed = reviewOne('a.csv', partial, `${partial.replace(/(\r?\n)?$/, '\n')}끝${','.repeat(partial.split(/\r?\n/)[0]!.split(',').length - 1)}\n`);
    expect(parsed.review.body.type, `씨앗 ${seed}\n${partial}`).toBe('csv');
    const { columns, rows } = review.body as CsvBody;
    const chosen = (change: string | null, cell: CsvCell) => (change !== null && rejected.has(change) ? cell.before : cell.after) ?? [];
    const body = parsed.review.body as CsvBody;
    expect(body.columns.map((column) => column.before), `씨앗 ${seed}`).toEqual(columns.flatMap((column) => chosen(column.change, column)));
    expect(body.rows.flatMap((row) => row.cells[0]!.before ?? []), `씨앗 ${seed}`).toEqual(rows.flatMap((row) => chosen(row.change, row.cells[0]!)));
    expect(review.compose(new Set(changes.map((change) => change.id)))).toBe(before);
    expect(review.compose(new Set())).toBe(after);
  }
});
