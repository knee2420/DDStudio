import type { EditOperation, FindOptions, Target } from 'contracts';
import { describe, expect, it } from 'vitest';
import { unknownNotations } from '../../src/editor/common/agent/documentGuide';
import { readBlocks } from '../../src/editor/common/documentText';
import { requireNotExcluded, requireOnlyInside, requireSameWords } from '../../src/editor/common/agent/editGuard';
import { applyOperations } from '../../src/editor/common/editOperations';
import { findInDocument, matchParticle } from '../../src/editor/common/findInDocument';
import { mergeEdit, toSuggestions } from '../../src/workbench/contrib/documentTools/common/agent/suggestions';

const uri = '글.md';
const find = (text: string, options: Partial<FindOptions>) => findInDocument(uri, text, { text: '고객', replacement: '사용자', matchCase: false, wholeWord: false, regex: false, ...options });
const nodeOf = (text: string, wanted: string) => readBlocks(uri, text).find((block) => block.text.includes(wanted))!.nodeId;
const at = (text: string, wanted: string): Target => ({ uri, sourceId: null, snapshotId: null, anchor: { kind: 'node', nodeId: nodeOf(text, wanted), range: null }, label: '' });

describe('모두 찾기', () => {
  const text = '고객은 왕이다. 고객이 늘었다. 고객센터에 전화한다. `고객`\n\n> 고객의 말\n\n[고객](고객.md) 링크\n';
  it('바꿀 곳, 건너뛸 곳, 애매한 곳으로 가른다', () => {
    expect(find(text, {}).map(({ text: found, group, nodeType, replacement }) => [found, group, nodeType, replacement])).toEqual([
      ['고객은', 'change', 'paragraph', '사용자는'],
      ['고객이', 'change', 'paragraph', '사용자가'],
      ['고객', 'unsure', 'paragraph', '사용자'],
      ['고객', 'skip', 'code', '사용자'],
      ['고객', 'skip', 'quote', '사용자'],
      ['고객', 'change', 'paragraph', '사용자'],
      ['고객', 'skip', 'link', '사용자'],
    ]);
  });
  it('찾은 그대로 보내면 그 자리가 바뀐다', () => {
    const operations = find(text, {}).filter((hit) => hit.group === 'change').map((hit): EditOperation => ({ op: 'replaceText', nodeId: (hit.target.anchor as { nodeId: string }).nodeId, find: hit.text, replace: hit.replacement!, nth: hit.nth }));
    expect(applyOperations(uri, text, operations)).toBe('사용자는 왕이다. 사용자가 늘었다. 고객센터에 전화한다. `고객`\n\n> 고객의 말\n\n[사용자](고객.md) 링크\n');
  });
  it('받침에 맞춰 조사를 바꾼다', () => {
    expect(matchParticle('서울', '으로')).toEqual({ from: '으로', to: '로' });
    expect(matchParticle('책', '가')).toEqual({ from: '가', to: '이' });
    expect(matchParticle('책', '의')).toBeNull();
    expect(matchParticle('ABC', '는')).toBeNull();
  });
  it('전체 단어와 정규식', () => {
    expect(find(text, { wholeWord: true })).toHaveLength(6);
    expect(find('2024년과 2025년', { text: '20(\\d\\d)년', replacement: "'$1년", regex: true }).map((hit) => hit.replacement)).toEqual(["'24년", "'25년"]);
  });
  it('편집기가 모르는 표기를 알아챈다', () => {
    expect(unknownNotations(':::callout {type="note"}\n\n글\n\n:::\n\n<table><tr><td>칸</td></tr></table>\n\n`<div>`\n')).toEqual([]);
    expect(unknownNotations(':::poll {a="1"} :::\n\n<iframe src="x"></iframe>')).toEqual([':::poll', '<iframe>']);
  });
});

describe('고치기 전에 막는 것', () => {
  const text = '# 하나\n\n첫 글\n\n# 둘\n\n둘째 글\n';
  const change = (wanted: string): EditOperation => ({ op: 'replaceText', nodeId: nodeOf(text, wanted), find: '글', replace: '말', nth: 1 });
  it('사람이 뺀 자리', () => {
    expect(() => requireNotExcluded(uri, text, [change('첫'), change('둘째')], [at(text, '둘째')])).toThrow('뺀 자리');
    expect(() => requireNotExcluded(uri, text, [change('첫')], [at(text, '둘째')])).not.toThrow();
  });
  it('고르지 않은 블록', () => {
    const only = (operation: EditOperation) => requireOnlyInside(uri, text, text, applyOperations(uri, text, [operation]), [at(text, '첫')]);
    expect(() => only(change('첫'))).not.toThrow();
    expect(() => only(change('둘째'))).toThrow('고르지 않은');
  });
  it('모양만 바꾸기', () => {
    expect(() => requireSameWords(uri, '가 나 다\n', ':::callout {type="note"}\n\n**가** 나 다\n\n:::\n')).not.toThrow();
    expect(() => requireSameWords(uri, '가 나 다\n', '가 나 라\n')).toThrow('글이 달라집니다');
  });
});

describe('사람이 먼저 고쳤을 때', () => {
  const base = '첫 글\n\n둘째 글\n';
  it('다른 곳이면 둘 다 남는다', () => expect(mergeEdit(uri, base, '첫 글 고침\n\n둘째 글\n', '첫 글\n\n새 둘째\n')).toEqual({ text: '첫 글 고침\n\n새 둘째\n', suggestions: [], lost: 0 }));
  it('같은 곳이면 사람 것을 두고 제안으로 돌린다', () => {
    const { text, suggestions } = mergeEdit(uri, base, '첫 글 사람\n\n둘째 글\n', '첫 글 에이전트\n\n둘째 글\n');
    expect(text).toBe('첫 글 사람\n\n둘째 글\n');
    expect(suggestions.map(({ before, after }) => [before, after])).toEqual([['첫 글 사람', '첫 글 에이전트']]);
  });
  it('넣기만 하는 제안도 이웃 글과 함께 자리를 갖는다', () => {
    const [suggestion] = toSuggestions(uri, base, [{ op: 'insert', after: nodeOf(base, '첫'), content: '사이 글' }]);
    expect(base.replace(suggestion!.before, suggestion!.after)).toBe('첫 글\n\n사이 글\n\n둘째 글\n');
  });
});
