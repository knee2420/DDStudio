import { createStyleSpec } from '@blocknote/core';
import { Mark } from '@tiptap/core';
import type { Contribution } from '../../src/index';

/** 테스트용 기능. `==글자==`를 읽고 쓴다. 바깥 기능을 꽂는 자리(extensions)를 확인할 때 쓴다. */
export const testHighlight: Contribution = {
  name: 'testHighlight',
  styles: {
    testHighlight: createStyleSpec(
      { type: 'testHighlight', propSchema: 'boolean' },
      {
        render: () => {
          const dom = document.createElement('mark');
          return { dom, contentDOM: dom };
        },
      },
    ),
  },
  storage: [
    Mark.create({
      name: 'testHighlight',
      markdownTokenizer: {
        name: 'testHighlight',
        level: 'inline',
        start: (src) => src.indexOf('=='),
        tokenize: (src, _tokens, lexer) => {
          const match = /^==([^=]+)==/.exec(src);
          if (!match) return undefined;
          return { type: 'testHighlight', raw: match[0], text: match[1], tokens: lexer.inlineTokens(match[1]) };
        },
      },
      parseMarkdown: (token, helpers) => helpers.applyMark('testHighlight', helpers.parseInline(token.tokens ?? [])),
      renderMarkdown: (node, helpers) => `==${helpers.renderChildren(node)}==`,
    }),
  ],
};
