import { describe, expect, test } from 'vitest';
import { contribExtensions, documentBlockRules, markdownSyntax, readDocumentBlocks, type Contribution } from '../src/index';

const extensions = contribExtensions();
const rules = documentBlockRules(extensions);
const examples = markdownSyntax.flatMap(({ name, example, alternates = [] }) => [example, ...alternates].map((markdown) => [name, markdown] as const));

describe('블록 규칙은 약속에 적은 한 벌뿐이다', () => {
  test.each(examples)('%s: 읽은 블록에는 모두 규칙이 있다 (%j)', (_, markdown) => {
    const types = readDocumentBlocks(`${markdown}\n`, extensions).map(({ type }) => type);
    expect(types.filter((type) => !rules.has(type))).toEqual([]);
  });

  test('담는다고 적은 것만 안에 블록이 있고, 적은 것은 모두 정말 담는다', () => {
    const parents = new Set<string>();
    for (const markdown of [...examples.map(([, markdown]) => markdown), '- [ ] 하나\n  - [ ] 둘']) {
      const blocks = readDocumentBlocks(`${markdown}\n`, extensions);
      for (const { parentIndex } of blocks) if (parentIndex !== null) parents.add(blocks[parentIndex]!.type);
    }
    expect([...parents].toSorted()).toEqual([...rules.values()].filter(({ holdsBlocks }) => holdsBlocks).map(({ type }) => type).toSorted());
  });

  test('같은 이름으로 읽히는 약속끼리는 규칙도 같다', () => {
    const lists = markdownSyntax.filter(({ block }) => block?.type === 'listItem');
    expect(lists.map(({ name }) => name).toSorted()).toEqual(['bulletListItem', 'checkListItem', 'numberedListItem']);
    expect(new Set(lists.map(({ block }) => block)).size).toBe(1);
  });

  test('새 블록은 약속에 적기만 하면 안쪽까지 읽는다', () => {
    const [stored] = extensions.find(({ name }) => name === 'callout')!.storage!;
    const tokenize = (src: string) => {
      const raw = /^:::card\n[\s\S]*?\n:::(?=\n|$)/.exec(src)?.[0];
      return raw === undefined ? undefined : { type: 'card', raw };
    };
    const card: Contribution = {
      name: 'card',
      syntax: [{ name: 'card', title: '카드', kind: 'block', example: ':::card\n\n글\n\n:::', block: { holdsBlocks: true } }],
      storage: [stored!.extend({ name: 'card', markdownTokenizer: { name: 'card', level: 'block', start: (src: string) => src.indexOf(':::card'), tokenize } })],
    };
    const own = [...extensions, card];
    const blocks = readDocumentBlocks(':::card\n\n첫 글\n\n- 하나\n\n:::\n\n끝\n', own);
    expect(blocks.map(({ type, parentIndex }) => [type, parentIndex])).toEqual([['card', null], ['paragraph', 0], ['listItem', 0], ['paragraph', null]]);
    expect(documentBlockRules(own).get('card')).toEqual({ type: 'card', title: '카드', holdsBlocks: true, approve: 'inside' });
  });

  test('체크 목록도 항목마다 읽는다', () => {
    const text = '- [ ] 하나\n  - [x] 안쪽\n  - 그냥\n- [x] 둘\n\n끝\n';
    const blocks = readDocumentBlocks(text, extensions);
    expect(blocks.map(({ type, text, options, parentIndex }) => [type, text, options.checked, parentIndex])).toEqual([
      ['listItem', '- [ ] 하나\n  - [x] 안쪽\n  - 그냥', false, null],
      ['listItem', '  - [x] 안쪽', true, 0],
      ['listItem', '  - 그냥', undefined, 0],
      ['listItem', '- [x] 둘', true, null],
      ['paragraph', '끝', undefined, null],
    ]);
    for (const block of blocks) expect(text.slice(block.start, block.end)).toBe(block.text);
    const apart = readDocumentBlocks('- [ ] 하나\n\n- [ ] 둘\n  - [ ] 셋\n', extensions);
    expect(apart.map(({ type, text }) => [type, text])).toEqual([['listItem', '- [ ] 하나'], ['listItem', '- [ ] 둘\n  - [ ] 셋'], ['listItem', '  - [ ] 셋']]);
  });
});
