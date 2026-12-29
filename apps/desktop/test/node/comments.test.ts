import type { CommentMaterial } from 'contracts';
import { describe, expect, it } from 'vitest';
import { followSpan } from '../../src/editor/common/anchors';
import { readAnswer } from '../../src/sessions/contrib/comments/common/managers';
import { keywordsOf } from '../../src/sessions/services/materials/common/keywords';

describe('글이 바뀐 뒤의 자리', () => {
  const follow = (before: string, after: string, wanted: string) => {
    const start = before.indexOf(wanted);
    const span = followSpan(before, after, { start, end: start + wanted.length });
    return span && after.slice(span.start, span.end);
  };
  it('앞이 늘면 밀리고, 뒤가 바뀌면 그대로다', () => {
    expect(follow('하나 둘 셋', '처음 하나 둘 셋', '둘')).toBe('둘');
    expect(follow('하나 둘 셋', '하나 둘 넷다섯', '둘')).toBe('둘');
  });
  it('안을 고치면 함께 늘고 준다', () => {
    expect(follow('고객은 늘었다. 끝', '고객은 많이 늘었다. 끝', '고객은 늘었다.')).toBe('고객은 많이 늘었다.');
    expect(follow('고객은 많이 늘었다. 끝', '고객은 늘었다. 끝', '고객은 많이 늘었다.')).toBe('고객은 늘었다.');
  });
  it('통째로 지우면 잃는다', () => expect(follow('하나 둘 셋', '하나  셋', '둘')).toBeNull());
});

it('자료에 글자 그대로 있는 것만 근거로 남긴다', () => {
  const material: CommentMaterial = { title: '조사.md', quote: '', detail: '', uri: '조사.md', sourceId: null, url: null, anchor: null };
  const answer = JSON.stringify({ text: '맞습니다', draft: null, evidence: [{ material: 1, quote: '고객이 두 배 늘었다' }, { material: 1, quote: '지어낸 말' }, { material: 9, quote: '없는 자료' }] });
  const read = readAnswer(`여기: ${answer}`, [{ material, text: '작년에 **고객이** 두 배\n늘었다.' }]);
  expect(read).toMatchObject({ text: '맞습니다', dropped: 2, evidence: [{ uri: '조사.md', quote: '고객이 두 배 늘었다', anchor: { kind: 'quote' } }] });
  expect(readAnswer('그냥 말', [])).toMatchObject({ text: '그냥 말', evidence: [] });
});

it('물음에서 조사를 떼고 찾을 말만 남긴다', () => {
  expect(keywordsOf('고객이 늘었다는 근거를 찾아줘')).toEqual(expect.arrayContaining(['고객', '늘었다']));
  expect(keywordsOf('고객이 늘었다는 근거를 찾아줘')).not.toContain('찾아줘');
});
