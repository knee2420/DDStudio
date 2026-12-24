import { findCssViolations } from 'dev-book/css-rules';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gapsFor, moveTo, renameLane } from '../src/core/edit';
import { layoutItems } from '../src/core/layout';
import { makeUndo, revert } from '../src/core/versions';
import { compareVersions, formatArrow, readSequence, readVersions, rewrite, startVersion, tidyHistory, type SequenceNode, type Undo } from '../src/index';
import { compare, openSequence } from './support';

const read = (steps: Parameters<typeof openSequence>[1], lanes = ['사람', '화면']) => {
  const opened = openSequence(lanes, steps);
  return { ...opened, sequence: () => readSequence(opened.port.getRoots())! };
};

it('화살표의 양 끝, 글, 이름을 읽고 같은 글로 되쓴다', () => {
  for (const text of ['사람 → 화면 : 보내기 `command.agent.send`', '사람 → 화면 : 예정 : 고칠 곳', '사람 → 화면 :', '화면 → 화면 : 제자리']) {
    const [item] = read([{ text }]).sequence().items;
    expect(item?.kind).toBe('arrow');
    expect(item?.kind === 'arrow' && formatArrow(item)).toBe(text);
  }
  expect(read([{ text: '사람->화면' }]).sequence().items[0]).toMatchObject({ kind: 'arrow', from: '사람', to: '화면', label: '' });
});

it('화살표가 아닌 줄은 메모로, 하위가 있거나 대괄호면 묶음으로 읽는다', () => {
  const { items } = read([{ text: '참고: 사람 → 화면' }, { text: '[빈 묶음]' }, { text: '실험', children: [{ text: '메모' }] }]).sequence();
  expect(items.map(({ kind, label }) => [kind, label])).toEqual([['comment', '참고: 사람 → 화면'], ['group', '빈 묶음'], ['group', '실험']]);
});

it('세로줄에 적지 않은 이름도 그리고, 보통 아웃라인은 시퀀스로 보지 않는다', () => {
  expect(read([{ text: '사람 → 서버 : 가' }]).sequence().lanes.at(-1)).toEqual({ id: null, name: '서버' });
  expect(readSequence([{ id: 'a', text: '할 일', children: [] }])).toBeNull();
});

it('세로줄 이름을 바꾸면 묶음 안의 화살표까지 바뀌고, 한 번에 되돌아간다', () => {
  const doc = read([{ text: '사람 → 화면 : 가 `x.y`' }, { text: '[실험]', children: [{ text: '화면 → 사람 : 나' }] }]);
  const before = doc.steps();
  doc.port.apply(renameLane(doc.sequence(), '화면', '브라우저'));
  expect(doc.lanes()).toEqual(['사람', '브라우저']);
  expect(doc.steps()).toEqual(['사람 → 브라우저 : 가 `x.y`', '[실험]', '  브라우저 → 사람 : 나']);
  doc.port.undo();
  expect(doc.steps()).toEqual(before);
});

it('모든 자리로 옮길 수 있고, 지금 자리와 자기 안은 빠진다', () => {
  const steps = [{ text: '가' }, { text: '[묶음]', children: [{ text: '나' }] }, { text: '다' }];
  const at = (id: string) => {
    const { sequence } = read(steps);
    const items = sequence().items;
    const target = items.find((item) => item.label === id)!;
    return gapsFor(layoutItems(items, sequence().stepsId).gaps, items, [target.id]).length;
  };
  // 자리는 모두 6개: 맨 앞, 가 뒤, 묶음 안 앞, 나 뒤, 묶음 뒤, 다 뒤
  expect([at('가'), at('묶음'), at('다')]).toEqual([4, 2, 4]);

  const doc = read(steps);
  const { items, stepsId } = doc.sequence();
  const inside = layoutItems(items, stepsId).gaps.find((gap) => gap.parentId === items[1]!.id && gap.afterId !== null)!;
  doc.port.apply([moveTo(inside, [items[0]!.id])]);
  expect(doc.steps()).toEqual(['[묶음]', '  나', '  가', '다']);
});

it('뺀 묶음은 제목만 자리를 차지한다', () => {
  const doc = read([{ text: '[실험]', children: [{ text: '사람 → 화면 : 가' }] }]);
  const rows = () => layoutItems(doc.sequence().items, doc.sequence().stepsId).rows.length;
  expect(rows()).toBe(2);
  doc.port.apply([{ op: 'complete', id: doc.sequence().items[0]!.id }]);
  expect(rows()).toBe(1);
});

describe('버전', () => {
  type Doc = ReturnType<typeof read>;
  const start = (doc: Doc) => doc.port.apply(startVersion(doc.port.getRoots(), compare));
  /** 앞의 index번째 버전과 그다음 것을 견준다 */
  const diff = (doc: Doc, index = 0) => {
    const list = readVersions(doc.port.getRoots());
    return compareVersions(list[index + 1]!.roots!, list[index]!.roots ?? doc.port.getRoots(), compare)!;
  };
  const say = ({ changes }: ReturnType<typeof diff>) => changes.map(({ kind, details, label }) => [kind, label, details.map(({ field }) => field).join()]);
  const reject = (doc: Doc, ...labels: string[]) => {
    const found = diff(doc);
    rewrite(doc.port, found.undo(labels.length ? found.changes.filter((change) => labels.includes(change.label)).map((change) => change.id) : 'all'));
  };
  const edited = () => {
    const doc = read([{ text: '사람 → 화면 : 가', note: '메모' }, { text: '나' }, { text: '[묶음]', children: [{ text: '다' }] }, { text: '라' }]);
    start(doc);
    const [a, b, group, d] = doc.sequence().items;
    doc.port.apply([
      { op: 'replace', id: a!.id, text: '화면 → 사람 : 가나' },
      { op: 'set_note', id: a!.id },
      { op: 'move', ids: [d!.id], under: a!.id, inside: false },
      { op: 'delete', id: b!.id },
      { op: 'insert_after', targetId: group!.id, items: [{ text: '[새 묶음]', children: [{ text: '마' }] }] },
    ]);
    return doc;
  };

  it('새것, 고친 것, 옮긴 것, 뺀 것을 가리고, 다음 버전을 시작해도 그대로다', () => {
    const doc = edited();
    const found = say(diff(doc));
    expect(found).toHaveLength(5);
    expect(found).toEqual(expect.arrayContaining([['changed', '가나', '이름,방향,메모'], ['removed', '나', ''], ['moved', '라', '자리'], ['new', '새 묶음', ''], ['new', '마', '']]));
    start(doc);
    expect(readVersions(doc.port.getRoots()).map(({ number, reason }) => [number, reason])).toEqual([[3, ''], [2, ''], [1, '처음 작성']]);
    expect(say(diff(doc))).toEqual([]);
    expect(say(diff(doc, 1))).toEqual(found);
  });

  it('끝난 버전에는 바뀐 것만 패치 노트로 남고, 그것으로 앞 버전을 그대로 되살린다', () => {
    const doc = edited();
    expect(doc.outline(2)).toEqual(['history', '  v2', '  v1 : 처음 작성']);
    const v1 = readVersions(doc.port.getRoots())[1]!.roots;
    start(doc);
    const lines = doc.outline(2);
    expect(lines.slice(0, 3)).toEqual(['history', '  v3', '  v2']);
    expect(lines.at(-1)).toBe('  v1 : 처음 작성');
    expect(lines).toEqual(
      expect.arrayContaining([
        '    고침 : 가나',
        '      이름 : 「가」 → 「가나」',
        '      방향 : 「사람 → 화면」 → 「화면 → 사람」',
        '      메모 : 「메모」 → 「없음」',
        '    뺌 : 나',
        '    옮김 : 라',
        '      자리 : 「묶음 다음」 → 「가나 다음」',
        '    새로 : [새 묶음]',
        '    새로 : 마',
      ]),
    );
    expect(readVersions(doc.port.getRoots())[2]!.roots).toEqual(v1);
    // 이름만 담은 줄이라, 끝난 버전에 그때의 모습이 통째로 남아 있지 않다
    expect(doc.port.getRoots()[2]!.children.map((node) => !!node.base)).toEqual([true, false, false]);
  });

  it('통째로 담긴 예전 파일과 에이전트가 직접 올린 버전을 패치 노트로 줄인다', () => {
    const doc = edited();
    const before = read([{ text: '가' }]).port.getRoots();
    let made = 0;
    const node = (text: string, children: SequenceNode[] = [], more = {}): SequenceNode => ({ id: `t${(made += 1)}`, text, children, ...more });
    const newId = () => `new${(made += 1)}`;
    const now = doc.port.getRoots().slice(0, 2);
    const v2 = [...before.map((part) => ({ ...part, children: part.text === '순서' ? [...part.children, node('나')] : part.children }))];
    const old = [...now, node('history', [node('v3 : 셋'), node('v2 : 둘', v2), node('v1 : 하나', before)])];
    const byAgent = [...now, node('history', [node('v3 : 셋', [], { base: v2 }), node('v2 : 둘', [], { base: before }), node('v1 : 하나')])];
    for (const roots of [old, byAgent]) {
      const tidied = tidyHistory(roots, compare, newId);
      const [third, second, first] = tidied[2]!.children;
      expect([third!.children, first!.children]).toEqual([[], []]);
      expect(second!.children.map((child) => child.text)).toEqual(['새로 : 나']);
      expect([!!third!.base, !!second!.base, !!second!.undo]).toEqual([true, false, true]);
      expect(readVersions(tidied)).toMatchObject(readVersions(roots).map(({ number, reason, roots: state }) => ({ number, reason, roots: state })));
      expect(tidyHistory(tidied, compare, newId)).toBe(tidied);
    }
  });

  it('무작위로 고쳐도 되돌리는 데 드는 것만으로 앞의 모습이 똑같이 나온다', () => {
    let seed = 11;
    const random = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
    let made = 0;
    for (let round = 0; round < 200; round += 1) {
      const before: SequenceNode[] = [{ id: 'l', text: '세로줄', children: [] }, { id: 's', text: '순서', children: ['a', 'b', 'c'].map((id) => ({ id, text: id, children: [{ id: `${id}1`, text: id, children: [] }] })) }];
      const after = structuredClone(before);
      for (let step = 0; step < 6; step += 1) {
        const lists: SequenceNode[][] = [];
        const visit = (list: SequenceNode[]) => (lists.push(list), list.forEach((one) => visit(one.children)));
        visit(after[1]!.children);
        const list = lists[random(lists.length)]!;
        const [taken] = random(2) ? list.splice(random(list.length || 1), 1) : [];
        if (taken && random(2)) after[1]!.children.push(taken);
        else if (random(2)) list.push({ id: `n${(made += 1)}`, text: '새것', children: [] });
        else if (list[0]) list[0].note = `메모${step}`;
      }
      expect(revert(after, JSON.parse(JSON.stringify(makeUndo(before, after))) as Undo)).toEqual(before);
    }
  });

  it('하나씩 거절하면 그것만 돌아가고, 얽힌 것은 함께 돌아간다', () => {
    const doc = edited();
    reject(doc, '가나');
    expect(doc.steps()).toEqual(['사람 → 화면 : 가', '라', '[묶음]', '  다', '[새 묶음]', '  마']);
    expect(doc.sequence().items[0]!.note).toBe('메모');
    reject(doc, '새 묶음');
    expect(doc.steps()).toEqual(['사람 → 화면 : 가', '라', '[묶음]', '  다']);
    reject(doc, '나');
    expect(say(diff(doc))).toEqual([['moved', '라', '자리']]);
  });

  it('모두 거절하면 앞 버전과 같아지고, 한 번에 되돌아간다', () => {
    const doc = edited();
    const [before, ids] = [doc.steps(), doc.sequence().items.map((item) => item.id)];
    reject(doc);
    expect(doc.steps()).toEqual(['사람 → 화면 : 가', '나', '[묶음]', '  다', '라']);
    expect(say(diff(doc))).toEqual([]);
    expect(doc.sequence().items[0]!.id).toBe(ids[0]);
    // 되살린 줄은 id가 달라도, 다음 버전에서까지 같은 줄로 본다
    start(doc);
    expect(say(diff(doc))).toEqual([]);
    doc.port.undo();
    doc.port.undo();
    expect(doc.steps()).toEqual(before);
  });

  it('묶음에 넣었다가 묶음을 거절해도 안에 든 줄을 잃지 않는다', () => {
    const doc = read([{ text: '가' }, { text: '나' }]);
    start(doc);
    const [a, b] = doc.sequence().items;
    const [group] = doc.port.apply([{ op: 'insert_after', targetId: b!.id, items: [{ text: '[묶음]' }] }]);
    doc.port.apply([{ op: 'move', ids: [a!.id, b!.id], under: group! }]);
    expect(doc.steps()).toEqual(['[묶음]', '  가', '  나']);
    reject(doc, '묶음');
    expect(doc.steps()).toEqual(['가', '나']);
    expect(doc.sequence().items.map((item) => item.id)).toEqual([a!.id, b!.id]);
  });

  it('세로줄의 이름만 바꾸면 세로줄 하나만 바뀐 것이고, 거절하면 화살표도 함께 돌아간다', () => {
    const doc = read([{ text: '사람 → 화면 : 가' }, { text: '화면 → 사람 : 나' }]);
    start(doc);
    doc.port.apply(renameLane(doc.sequence(), '화면', '브라우저'));
    doc.port.apply([{ op: 'replace', id: doc.sequence().items[1]!.id, text: '브라우저 → 사람 : 나나' }]);
    expect(say(diff(doc))).toEqual([['changed', '세로줄 「브라우저」', '이름'], ['changed', '나나', '이름']]);
    reject(doc, '세로줄 「브라우저」');
    expect(doc.steps()).toEqual(['사람 → 화면 : 가', '화면 → 사람 : 나나']);
    expect(doc.sequence().lanes.every((lane) => lane.id)).toBe(true);
  });
});

it('디자인 토큰만 쓴다', () => {
  expect(findCssViolations(join(import.meta.dirname, '../src/ui/sequence.css'))).toEqual([]);
});
