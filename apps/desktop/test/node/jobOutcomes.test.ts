import { expect, it } from 'vitest';
import { addDecision, mergeReviews } from '../../src/sessions/services/jobOutcomes/common/jobOutcomes';

const decide = (status: 'kept' | 'reverted', count: number, texts: string[] = [], isUndone = false, uri = '글.md') => ({ uri, status, count, texts, isUndone });

it('정한 것을 문서마다 모으고, 무르면 뺀다', () => {
  let reviews = addDecision([], decide('kept', 2));
  reviews = addDecision(reviews, decide('reverted', 2, ['가', '나']));
  expect(reviews).toEqual([{ uri: '글.md', kept: 2, reverted: 2, revertedTexts: ['가', '나'] }]);
  reviews = addDecision(reviews, decide('reverted', 1, ['가'], true));
  expect(reviews).toEqual([{ uri: '글.md', kept: 2, reverted: 1, revertedTexts: ['나'] }]);
  expect(addDecision(addDecision([], decide('kept', 1)), decide('kept', 1, [], true))).toEqual([]);
});
it('여러 일의 것을 합친다', () => {
  const one = addDecision([], decide('reverted', 1, ['가']));
  expect(mergeReviews([...one, ...addDecision([], decide('kept', 3)), ...addDecision([], decide('kept', 1, [], false, '다른.md'))])).toEqual([
    { uri: '글.md', kept: 3, reverted: 1, revertedTexts: ['가'] },
    { uri: '다른.md', kept: 1, reverted: 0, revertedTexts: [] },
  ]);
});
