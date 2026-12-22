import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';

const lowlight = createLowlight(common);

/** 고를 수 있는 언어 */
export const CODE_LANGUAGES: string[] = lowlight.listLanguages().sort();

/** 코드 블록. 언어에 맞게 글자를 색으로 구분한다 */
export const CodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    // 화면에서 줄을 바꿔 보일지. 파일에는 남지 않는다
    return { ...this.parent?.(), wrap: { default: false, rendered: false } };
  },
  // 코드 안에 ```가 있으면 더 긴 울타리로 감싼다
  renderMarkdown: (node) => {
    const code = node.content?.map((child) => child.text).join('') ?? '';
    const longest = Math.max(2, ...(code.match(/^`{3,}/gm) ?? []).map((fence) => fence.length));
    const fence = '`'.repeat(longest + 1);
    return `${fence}${node.attrs?.language ?? ''}\n${code}\n${fence}`;
  },
}).configure({ lowlight, enableTabIndentation: true, tabSize: 2 });
