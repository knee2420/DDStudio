import { OUTLINE_FORMAT_VERSION, serializeOutline } from 'editor-outline';
import { expect, it } from 'vitest';
import { quoteAt, spanOfBlocks } from '../../src/editor/common/anchors';
import { requireOnlyInside, touchesAt } from '../../src/editor/common/agent/editGuard';

const cut = (text: string, span: { start: number; end: number } | null) => span && text.slice(span.start, span.end);

it('적힌 그대로 찾는다. 같은 글이 여럿이면 화면의 자리와 겹치는 것', () => {
  const text = '같은 글\n\n사이\n\n같은 글\n';
  expect(spanOfBlocks(text, { markdown: '같은 글', shown: { start: 10, end: 14 }, nth: 1 })).toEqual({ start: 10, end: 14 });
});
it('보이는 글이 없으면 몇 번째인지로 찾는다', () => {
  const text = '![[a.png]]\n\n글\n\n![[a.png]]\n';
  expect(spanOfBlocks(text, { markdown: '![[a.png]]', shown: null, nth: 2 })?.start).toBe(15);
});
it('편집기가 다르게 적는 표기면 화면에서 찾은 자리를 줄 단위로 넓힌다', () => {
  const text = '머리\r\n\r\n* 하나\r\n* 둘\r\n\r\n끝';
  expect(cut(text, spanOfBlocks(text, { markdown: '- 하나\n- 둘', shown: { start: text.indexOf('하나'), end: text.indexOf('둘') + 1 }, nth: 1 }))).toBe('* 하나\r\n* 둘');
});
it('여러 블록에 걸친 자리는 그 블록들을 모두 고칠 수 있고, 밖은 막는다', () => {
  const text = '가\n\n나\n\n다\n';
  const targets = [{ uri: '글.md', sourceId: null, snapshotId: null, label: '', anchor: quoteAt(text, spanOfBlocks(text, { markdown: '가\n\n나', shown: null, nth: 1 })!) }];
  expect(touchesAt('글.md', text, targets[0]!)).toHaveLength(2);
  expect(() => requireOnlyInside('글.md', text, text, '가2\n\n나2\n\n다\n', targets)).not.toThrow();
  expect(() => requireOnlyInside('글.md', text, text, '가\n\n나\n\n다2\n', targets)).toThrow('고르지 않은 자리');
});

it('아웃라인에서 여러 불릿에 걸친 quote 자리는 고른 불릿만 고칠 수 있고 밖은 막는다', () => {
  const serialize = (texts: [string, string, string]) =>
    serializeOutline({
      version: OUTLINE_FORMAT_VERSION,
      id: 'o',
      title: '제목',
      createdAt: 0,
      updatedAt: 0,
      rootNodes: [
        { id: 'n1', text: texts[0], children: [] },
        { id: 'n2', text: texts[1], children: [] },
        { id: 'n3', text: texts[2], children: [] },
      ],
    });
  const doc = serialize(['첫 불릿', '둘째 불릿', '셋째 불릿']);
  const targets = [{ uri: '메모.outline', sourceId: null, snapshotId: null, label: '', anchor: quoteAt('첫 불릿\n둘째 불릿\n셋째 불릿', { start: 0, end: 11 }) }];
  expect(touchesAt('메모.outline', doc, targets[0]!).map((t) => t.nodeId)).toEqual(['n1', 'n2']);
  expect(() => requireOnlyInside('메모.outline', doc, doc, serialize(['고친 첫째', '고친 둘째', '셋째 불릿']), targets)).not.toThrow();
  expect(() => requireOnlyInside('메모.outline', doc, doc, serialize(['첫 불릿', '둘째 불릿', '건드린 셋째']), targets)).toThrow('고르지 않은 자리');
});
