import * as editor from 'editor-blocknote';
import type { Contribution } from 'editor-blocknote';
import { describe, expect, it } from 'vitest';
import { locate } from '../../src/editor/common/anchors';
import { createDocumentCompare } from '../../src/editor/common/documentCompare';
import { readBlocks } from '../../src/editor/common/documentText';
import { applyOperations } from '../../src/editor/common/editOperations';
import { createMarkdownEngineFromModule, registerMarkdownEngine } from '../../src/editor/common/markdownEngine';
import { compareHunks } from '../../src/workbench/contrib/review/common/hunks';

// 새 블록을 더할 때 하는 일은 이것뿐이다: 기능의 contribution에 표기와 약속을 적는다
const [stored] = editor.contribExtensions().find(({ name }) => name === 'callout')!.storage!;
const card: Contribution = {
  name: 'card',
  syntax: [{ name: 'card', title: '카드', kind: 'block', example: ':::card\n\n글\n\n:::', block: { holdsBlocks: true } }],
  storage: [
    stored!.extend({
      name: 'card',
      markdownTokenizer: {
        name: 'card',
        level: 'block',
        start: (src: string) => src.indexOf(':::card'),
        tokenize: (src: string) => {
          const raw = /^:::card\n[\s\S]*?\n:::(?=\n|$)/.exec(src)?.[0];
          return raw === undefined ? undefined : { type: 'card', raw };
        },
      },
    }),
  ],
};
registerMarkdownEngine(createMarkdownEngineFromModule({ ...editor, contribExtensions: () => [...editor.contribExtensions(), card] }));

const uri = '글.md';
const text = '# 제목\n\n:::card\n\n첫 글은 배경을 말한다.\n\n둘째 글은 목표를 말한다.\n\n:::\n\n끝 문단.\n';

describe('편집기에 등록한 새 블록을 모두가 똑같이 나눈다', () => {
  const blocks = readBlocks(uri, text);
  const [, own, first, second] = blocks;
  const after = applyOperations(uri, text, [
    { op: 'replaceText', nodeId: first!.nodeId, find: '배경', replace: '이유', nth: 1 },
    { op: 'replaceText', nodeId: second!.nodeId, find: '목표', replace: '순서', nth: 1 },
  ]);

  it('에이전트는 안의 글을 따로 읽고 고친다', () => {
    expect(blocks.map(({ type, parentId }) => [type, parentId === own!.nodeId])).toEqual([['heading', false], ['card', false], ['paragraph', true], ['paragraph', true], ['paragraph', false]]);
    expect(after).toBe(text.replace('배경', '이유').replace('목표', '순서'));
  });
  it('승인 화면은 고친 글마다 따로 정하고, 자리도 에이전트가 읽은 블록과 같다', () => {
    const { review, hunks } = compareHunks(uri, text, after);
    expect(hunks.map(({ hunk }) => [hunk.before, hunk.after, hunk.group])).toEqual([['첫 글은 배경을 말한다.', '첫 글은 이유을 말한다.', '본문'], ['둘째 글은 목표를 말한다.', '둘째 글은 순서를 말한다.', '본문']]);
    const read = readBlocks(uri, after).filter(({ parentId }) => parentId !== null);
    expect(hunks.map(({ hunk }) => hunk.target.anchor)).toEqual(read.map(({ nodeId }) => ({ kind: 'node', nodeId, range: null })));
    const span = locate(uri, after, hunks[1]!.hunk.target.anchor!)!;
    expect(after.slice(span.start, span.end)).toBe('둘째 글은 순서를 말한다.');
    expect(review!.compose(new Set([hunks[0]!.changeId]))).toBe(text.replace('목표', '순서'));
  });
  it('새로 생긴 블록은 약속에 적은 이름으로 한 번에 정한다', () => {
    expect(compareHunks(uri, '끝 문단.\n', text.slice(6)).hunks.map(({ hunk }) => hunk.group)).toEqual(['카드']);
  });
  it('버전 비교도 같은 곳을 짚는다', () => {
    const [file] = createDocumentCompare().review([{ path: uri, content: text }], [{ path: uri, content: after }]).getState().files;
    expect(file!.changes.map(({ label }) => label)).toEqual(compareHunks(uri, text, after).hunks.map(({ hunk }) => hunk.after));
  });
});
