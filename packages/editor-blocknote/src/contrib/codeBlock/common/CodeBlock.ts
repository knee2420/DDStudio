import { codeBlockOptions, syntaxHighlighter } from '@blocknote/code-block';
import { createCodeBlockSpec } from '@blocknote/core';
import { CodeBlock as TiptapCodeBlock } from '@tiptap/extension-code-block';

/** BlockNote의 코드 블록. 언어 목록과 색도 BlockNote의 것이다 */
export const createCodeBlock = () => createCodeBlockSpec({ ...codeBlockOptions, defaultLanguage: '' });
export const codeColors = syntaxHighlighter;

/** 저장 표기. 코드 안에 ```가 있으면 더 긴 울타리로 감싼다 */
export const StoredCodeBlock = TiptapCodeBlock.extend({
  renderMarkdown: (node) => {
    const code = node.content?.map((child) => child.text).join('') ?? '';
    const longest = Math.max(2, ...(code.match(/^`{3,}/gm) ?? []).map((fence) => fence.length));
    const fence = '`'.repeat(longest + 1);
    return `${fence}${node.attrs?.language ?? ''}\n${code}\n${fence}`;
  },
});
