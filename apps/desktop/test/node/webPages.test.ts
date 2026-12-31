import { describe, expect, it } from 'vitest';
import { mentionsHost } from '../../src/workbench/contrib/webPages/common/webPages';

describe('사람이 적어 준 안쪽 주소인지 본다', () => {
  it.each([
    ['http://localhost:3000/a 를 봐 줘', 'localhost:3000', true],
    ['localhost:3000을 봐 줘', 'localhost:3000', true],
    ['localhost:30001을 봐 줘', 'localhost:3000', false],
    ['notlocalhost:3000', 'localhost:3000', false],
    ['내 개발 서버를 봐 줘', 'localhost:3000', false],
  ])('%s · %s → %s', (text, host, expected) => expect(mentionsHost(text, host)).toBe(expected));
});
