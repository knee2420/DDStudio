import { expect, it } from 'vitest';
import type { ReviewBody, TextBody } from '../src/index';
import { reviewOne, seeded } from './helpers';

const kinds = (path: string, before: string, after: string) => reviewOne(path, before, after).changes.map((change) => change.kind);
const [p1, p2, p3] = ['첫 문단은 배경을 설명한다.', '둘째 문단은 목표를 적는다.', '셋째 문단은 일정을 다룬다.'];

const isText = (body: ReviewBody): body is TextBody => body.type === 'document' || body.type === 'text';

it('문단 순서만 바꾸면 이동 하나다', () => {
  const { changes, undo } = reviewOne('a.md', `${p1}\n\n${p2}\n\n${p3}`, `${p3}\n\n${p1}\n\n${p2}`);
  expect(changes).toEqual([expect.objectContaining({ kind: 'moved', label: p3 })]);
  expect(undo(changes[0]!.id)).toBe(`${p1}\n\n${p2}\n\n${p3}`);
});

it('문단을 나누거나 합치면 변경 하나다', () => {
  expect(kinds('a.md', `${p1} ${p2}\n`, `${p1}\n\n${p2}\n`)).toEqual(['split']);
  expect(kinds('a.md', `${p1}\n\n${p2}\n`, `${p1} ${p2}\n`)).toEqual(['merged']);
});

it('줄바꿈 방식만 바뀌면 서식 변경 하나고, 되돌리면 원문 그대로다', () => {
  for (const path of ['a.md', 'a.txt']) {
    const { changes, undo } = reviewOne(path, '가\n\n나\n다\n', '가\r\n\r\n나\r\n다\r\n');
    expect(changes).toEqual([expect.objectContaining({ id: 'format', label: 'LF → CRLF' })]);
    expect(undo('format')).toBe('가\n\n나\n다\n');
  }
});

it('줄바꿈 방식과 내용이 함께 바뀌면 따로 정한다', () => {
  const { changes, undo } = reviewOne('a.md', `${p1}\n\n${p2}\n`, `${p1} 끝.\r\n\r\n${p2}\r\n`);
  expect(changes.map((change) => change.id)).toEqual(['block:0', 'format']);
  expect(undo('format')).toBe(`${p1} 끝.\n\n${p2}\n`);
  expect(undo('block:0')).toBe(`${p1}\r\n\r\n${p2}\r\n`);
});

it('이어진 문단을 여럿 고쳐도 하나씩 정한다', () => {
  const { changes, undo } = reviewOne('a.md', `${p1}\n\n${p2}\n\n${p3}\n`, `${p1} 덧붙임.\n\n${p2} 덧붙임.\n\n${p3} 덧붙임.\n`);
  expect(changes).toHaveLength(3);
  expect(undo(changes[1]!.id)).toBe(`${p1} 덧붙임.\n\n${p2}\n\n${p3} 덧붙임.\n`);
});

it('목록은 항목마다, 표와 코드는 통째로 본다', () => {
  expect(kinds('a.md', '- 하나\n- 둘\n- 셋\n', '- 하나\n- 둘째\n- 셋\n- 넷\n')).toEqual(['modified', 'added']);
  expect(kinds('a.md', '| 이름 | 값 |\n|---|---|\n| 가 | 1 |\n', '| 이름 | 값 |\n|---|---|\n| 가 | 2 |\n| 나 | 3 |\n')).toEqual(['modified']);
  expect(kinds('a.md', '```js\nlet a = 1;\n\n# 주석\n```\n', '```js\nlet a = 2;\n\n# 주석\n```\n')).toEqual(['modified']);
});

it('지운 끝 문단을 되살려도 앞 문단에 붙지 않는다', () => {
  const { changes, undo } = reviewOne('a.md', `${p1}\n\n${p2}`, `${p3} 전혀 다른 이야기로 새로 썼다\n`);
  expect(undo(...changes.filter((change) => change.kind === 'removed').map((change) => change.id))).toMatch(/다\.\n\n|다\n\n/);
});

it('조사와 어미만 바뀐 곳을 짚고, 거의 다 바뀌면 잘게 나누지 않는다', () => {
  const { body } = reviewOne('a.md', p1, p2).review;
  if (!isText(body)) throw new Error();
  expect(body.inline('프로젝트의 목표를 정리했다', '프로젝트가 목표를 정리한다')).toEqual([
    { kind: 'same', text: '프로젝트' },
    { kind: 'removed', text: '의' },
    { kind: 'added', text: '가' },
    { kind: 'same', text: ' 목표를 정리' },
    { kind: 'removed', text: '했' },
    { kind: 'added', text: '한' },
    { kind: 'same', text: '다' },
  ]);
  expect(body.inline('오늘 날씨가 맑다', '회의 자료를 다시 준비해야 한다')).toHaveLength(2);
});

it('공백 무시를 켜면 공백만 바뀐 줄이 사라진다', () => {
  const [before, after] = ['가 나\n다 라\n', '가   나\n다 마\n'];
  expect(reviewOne('a.txt', before, after).changes).toHaveLength(1);
  const { review, undo, changes } = reviewOne('a.txt', before, after, { ignoreWhitespace: true });
  expect(isText(review.body) && review.body.rows.filter((row) => row.change)).toEqual([expect.objectContaining({ before: expect.objectContaining({ text: '다 라' }) })]);
  expect(undo(changes[0]!.id)).toBe(before);
});

it('속성은 여러 줄 값, 중첩, 따옴표 속 쉼표를 그대로 읽는다', () => {
  const before = '---\nsummary: |\n  첫 줄\n  둘째 줄\nauthor:\n  name: 지니\n# 분류\ntags: ["a, b", c]\nurl: http://x\n---\n\n본문\n';
  const after = before.replace('지니', '하늘').replace('url: http://x\n', 'status: done\n');
  const { review, changes, undo } = reviewOne('a.md', before, after);
  expect(changes.map(({ id, kind }) => [id, kind])).toEqual([['property:author', 'modified'], ['property:status', 'added'], ['property:url', 'removed']].sort((a, b) => ['property:author', 'property:url', 'property:status'].indexOf(a[0]!) - ['property:author', 'property:url', 'property:status'].indexOf(b[0]!)));
  expect(isText(review.body) && review.body.properties[0]).toEqual({ change: null, key: 'summary', before: '첫 줄\n둘째 줄\n', after: '첫 줄\n둘째 줄\n' });
  expect(undo('property:url')).toBe(before.replace('지니', '하늘').replace('url: http://x\n', 'url: http://x\nstatus: done\n'));
  expect(undo('property:author')).toBe(after.replace('하늘', '지니'));
});

it('읽을 수 없는 속성은 글로 견주어 잃지 않는다', () => {
  const { changes, undo } = reviewOne('a.md', '---\na: [1\n---\n본문이 여기 있다\n', '---\na: [2\n---\n본문이 여기 있다 더\n');
  expect(changes.length).toBeGreaterThan(0);
  expect(undo(...changes.map((change) => change.id))).toBe('---\na: [1\n---\n본문이 여기 있다\n');
});

it('일부만 되돌려도 문단이 사라지거나 겹치지 않는다', () => {
  for (let seed = 1; seed <= 400; seed += 1) {
    const random = seeded(seed);
    const forms = [(n: number) => `문단 ${n}은 ${n * 37}번째 이야기를 다룬다.`, (n: number) => `## 제목 ${n * 37}`, (n: number) => `- 항목 ${n * 37}`, (n: number) => `\`\`\`\n코드 ${n * 37}\n\n끝\n\`\`\``];
    const make = (n: number) => forms[n % forms.length]!(n);
    const before = Array.from({ length: 1 + random.below(9) }, (_, i) => make(i));
    const after = before.filter(() => !random.chance(0.2)).map((text) => (random.chance(0.2) ? text.replace(/(\d)(?=\D*$)/, '$1 고침') : text));
    if (random.chance(0.4) && after.length > 1) after.push(after.shift()!);
    for (let n = random.below(3); n > 0; n -= 1) after.splice(random.below(after.length + 1), 0, make(100 + n));
    const [old, now] = [`${before.join('\n\n')}\n`, after.length ? `${after.join('\n\n')}${random.chance(0.5) ? '\n' : ''}` : ''];
    if (old === now) continue;
    const { review, changes, undo } = reviewOne('a.md', old, now);
    expect(undo(), `씨앗 ${seed}`).toBe(now);
    expect(undo(...changes.map((change) => change.id)), `씨앗 ${seed}`).toBe(old);

    const rejected = new Set(changes.filter(() => random.chance(0.5)).map((change) => change.id));
    if (!isText(review.body)) throw new Error();
    const expected = review.body.rows.flatMap((row) => (row.change !== null && rejected.has(row.change) ? row.before : row.after)?.text ?? []);
    const again = reviewOne('a.md', undo(...rejected), `${undo(...rejected)}\n\n덧붙임 하나`).review.body;
    if (!isText(again)) throw new Error();
    expect(again.rows.flatMap((row) => row.before?.text ?? []), `씨앗 ${seed}`).toEqual(expected);
  }
});
