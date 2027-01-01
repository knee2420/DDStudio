import * as editor from 'editor-blocknote';
import type { Contribution } from 'editor-blocknote';
import { expect, it } from 'vitest';
import { locate } from '../../src/editor/common/anchors';
import { describeEditor } from '../../src/editor/common/agent/documentGuide';
import { findInDocument } from '../../src/editor/common/findInDocument';
import { createMarkdownEngineFromModule, registerMarkdownEngine } from '../../src/editor/common/markdownEngine';
import { extractorFor } from '../../src/editor/common/textExtractors';
import { readLibrary } from '../../src/workbench/contrib/library/common/library';

// 문장 안의 새 표기를 더할 때 하는 일은 이것뿐이다: 기능의 contribution에 표기와 약속을 적는다
const [stored] = editor.contribExtensions().find(({ name }) => name === 'wikilink')!.storage!;
const ticket: Contribution = {
  name: 'ticket',
  syntax: [
    {
      name: 'ticket', title: '업무표', kind: 'inline', example: '[ticket doc="문서" no="12" title="보일 글"]',
      attributes: { doc: { required: true }, no: {}, title: {} },
      inline: { shows: ['title'] },
      refers: { to: 'document', by: 'doc' },
    },
  ],
  storage: [
    stored!.extend({
      name: 'ticket',
      markdownTokenizer: {
        name: 'ticket',
        level: 'inline',
        start: (src: string) => src.indexOf('[ticket '),
        tokenize: (src: string) => {
          const raw = /^\[ticket [^\]\n]*\]/.exec(src)?.[0];
          return raw === undefined ? undefined : { type: 'ticket', raw, attributes: Object.fromEntries([...raw.matchAll(/(\w+)="([^"]*)"/g)].map((match) => [match[1], match[2]])) };
        },
      },
    }),
  ],
};
registerMarkdownEngine(createMarkdownEngineFromModule({ ...editor, contribExtensions: () => [...editor.contribExtensions(), ticket], markdownSyntax: [...editor.markdownSyntax, ...ticket.syntax!] }));

const uri = '글.md';
const text = '계획은 [ticket doc="계획" no="12" title="큰 일"] 에 있다\n';

it('편집기에 등록한 새 표기를 모두가 따라온다', () => {
  // 찾기는 건너뛴다
  const hits = findInDocument(uri, text, { text: '계획', replacement: '설계', matchCase: false, wholeWord: false, regex: false });
  expect(hits.map(({ group, reason }) => [group, reason])).toEqual([['change', null], ['skip', '문서 링크']]);
  // 화면에서 고른 글의 자리를 찾는다
  expect(locate(uri, text, { kind: 'quote', exact: '큰 일 에 있다', prefix: '', suffix: '' })).toEqual({ start: text.indexOf('큰 일'), end: text.length - 1 });
  // 자료로 센다
  expect(readLibrary(uri, text, [], { citation: () => undefined, file: (target) => `${target}.md` }).map(({ key, uses }) => [key, uses[0]!.text])).toEqual([['found:계획.md', '큰 일']]);
  // 색인이 링크로 안다
  expect(extractorFor(uri)!(text).links.map(({ target }) => target)).toEqual(['계획']);
  // 에이전트의 안내에 나온다
  expect(describeEditor('md').find(({ name }) => name === 'ticket')?.notation).toBe(ticket.syntax![0]!.example);
});
