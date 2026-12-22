import { Mark } from '@tiptap/core';

/** 테스트용 확장. `==글자==`를 읽고 쓴다. 바깥 확장을 꽂는 자리(extensions)를 확인할 때 쓴다. */
export const TestHighlight = Mark.create({
  name: 'testHighlight',
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: () => ['mark', 0],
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
});
