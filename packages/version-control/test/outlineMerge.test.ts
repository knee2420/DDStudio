import { describe, expect, it } from 'vitest';
import { createVersionControl, resolveMerge, type OutlineNode } from '../src/index';

const vc = createVersionControl();
let clock = 0;
const n = (id: string, ...children: OutlineNode[]): OutlineNode => ({ id, text: id, children, createdAt: 1, updatedAt: (clock += 1) });
const write = (rootNodes: OutlineNode[], fields = {}) => `${JSON.stringify({ version: '1.0.0', id: 'doc', title: '제목', rootNodes, createdAt: 1, updatedAt: (clock += 1), ...fields }, null, 2)}\n`;
const show = (nodes: OutlineNode[]): string => nodes.map((node) => node.text + (node.note ? `/${String(node.note)}` : '') + (node.children?.length ? `(${show(node.children)})` : '')).join(' ');
const merge = (base: OutlineNode[], local: OutlineNode[], external: OutlineNode[]) => vc.merge('a.outline', write(base), write(local), write(external));
const result = (...sides: Parameters<typeof merge>) => {
  const merged = merge(...sides);
  return merged.text === null ? null : show((JSON.parse(merged.text) as { rootNodes: OutlineNode[] }).rootNodes);
};

describe('아웃라인 합치기', () => {
  it('나란한 노드를 따로 고치거나, 한 노드의 다른 칸을 고쳤으면 묻지 않고 합친다', () => {
    expect(result([n('가'), n('나')], [{ ...n('가'), text: '가가' }, n('나')], [n('가'), { ...n('나'), text: '나나' }])).toBe('가가 나나');
    expect(result([n('가')], [{ ...n('가'), text: '가가' }], [{ ...n('가'), note: '메모' }])).toBe('가가/메모');
  });

  it('넣기, 지우기, 옮기기를 함께 받는다', () => {
    const base = [n('가'), n('나'), n('다'), n('라')];
    expect(result(base, [n('가'), n('새1'), n('나'), n('다'), n('라')], [n('라'), n('가'), n('나'), n('새2')])).toBe('라 가 새1 나 새2');
    expect(result(base, [n('가', n('나')), n('다'), n('라')], [n('가'), n('나'), n('라', n('다'))])).toBe('가(나) 라(다)');
  });

  it('같은 칸을 다르게 고쳤을 때만 묻고, 고른 대로 온전한 파일이 된다', () => {
    const merged = merge([n('가'), n('나')], [{ ...n('가'), text: '내 것' }, n('나'), n('다')], [{ ...n('가'), text: '남의 것' }, n('나')]);
    expect(merged.text).toBeNull();
    const conflicts = merged.regions.filter((region) => region.type === 'conflict');
    expect(conflicts).toMatchObject([{ id: '가:text', label: '내 것', local: ['      "text": "내 것",'], external: ['      "text": "남의 것",'] }]);
    const pick = (choice: 'local' | 'external' | 'both') => resolveMerge(merged, new Map([['가:text', choice]]))!;
    expect(show(JSON.parse(pick('external')).rootNodes)).toBe('남의 것 나 다');
    expect(merged.isValid(pick('local'))).toBe(true);
    // 한 칸에 둘을 다 넣을 수는 없다
    expect(merged.isValid(pick('both'))).toBe(false);
  });

  it('메모를 지운 것과 고친 것이 겹치면 묻는다', () => {
    const noted = (note?: string) => [{ ...n('가'), ...(note && { note }) }];
    const merged = merge(noted('메모'), noted(), noted('고친 메모'));
    const pick = (choice: 'local' | 'external') => show(JSON.parse(resolveMerge(merged, new Map([['가:note', choice]]))!).rootNodes);
    expect([pick('local'), pick('external')]).toEqual(['가', '가/고친 메모']);
  });

  it('한쪽이 지운 것을 다른 쪽이 고쳤으면 안에 든 것까지 남기고 알린다', () => {
    const base = [n('묶음', n('가')), n('나')];
    const renamed = [{ ...n('묶음', n('가')), text: '새 이름' }, n('나')];
    expect(result(base, renamed, [n('나')])).toBe('새 이름(가) 나');
    expect(merge(base, [n('나')], renamed).kept).toEqual(['새 이름']);
    // 지운 묶음 안에 새것을 넣었으면 묶음만 남긴다
    expect(result(base, [n('나')], [n('묶음', n('가'), n('새것')), n('나')])).toBe('묶음(새것) 나');
    expect(merge(base, base, [n('나')]).kept).toBeUndefined();
  });

  it('서로의 안으로 옮겨도 잃지 않는다', () => {
    expect(result([n('가'), n('나')], [n('나', n('가'))], [n('가', n('나'))])).toBe('나(가)');
  });

  it('제목이 겹치면 묻고, 아웃라인으로 읽을 수 없으면 줄로 합친다', () => {
    const [base, local, external] = ['제목', '내 제목', '남의 제목'].map((title) => write([n('가')], { title }));
    const merged = vc.merge('a.outline', base!, local!, external!);
    expect(merged.regions.find((region) => region.type === 'conflict')?.id).toBe(':title');
    expect(vc.merge('a.outline', base!, base!, `${base}깨짐`).regions).toHaveLength(1);
  });

  it('무작위로 고쳐도 한쪽에만 있는 새것과 양쪽에 남은 것을 잃거나 겹치지 않는다', () => {
    let seed = 7;
    const random = (max: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % max;
    const ids = (nodes: OutlineNode[]): string[] => nodes.flatMap((node) => [node.id, ...ids(node.children ?? [])]);
    const change = (roots: OutlineNode[], mark: string) => {
      const next = structuredClone(roots);
      for (let step = 0; step < 5; step += 1) {
        const lists: OutlineNode[][] = [];
        const visit = (list: OutlineNode[]) => (lists.push(list), list.forEach((node) => visit(node.children!)));
        const pick = () => (lists.length = 0, visit(next), lists[random(lists.length)]!);
        const list = pick();
        const at = random(list.length + 1);
        const kind = random(3);
        if (kind === 0) list.splice(at, 0, n(`${mark}${step}`));
        else if (kind === 1) {
          const [taken] = list.splice(at, 1);
          if (taken && random(2)) pick().push(taken);
        } else if (list[at]) list[at]!.note = mark;
      }
      return next;
    };
    for (let round = 0; round < 300; round += 1) {
      const base = [n('가', n('나', n('다')), n('라')), n('마', n('바')), n('사')];
      const [local, external] = [change(base, 'L'), change(base, 'E')];
      const merged = merge(base, local, external);
      const text = merged.text ?? resolveMerge(merged, new Map(merged.regions.flatMap((region) => (region.type === 'conflict' ? [[region.id, 'local' as const]] : []))))!;
      expect(merged.isValid(text)).toBe(true);
      const [b, l, e, got] = [ids(base), ids(local), ids(external), ids((JSON.parse(text) as { rootNodes: OutlineNode[] }).rootNodes)];
      expect(new Set(got).size).toBe(got.length);
      expect(got).toEqual(expect.arrayContaining([...l, ...e].filter((id) => !b.includes(id) || (l.includes(id) && e.includes(id)))));
      expect(got.filter((id) => !l.includes(id) && !e.includes(id))).toEqual([]);
    }
  });
});
