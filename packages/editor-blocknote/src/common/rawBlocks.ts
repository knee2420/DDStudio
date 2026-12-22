import { createBlockSpec, createStyleSpec } from '@blocknote/core';

/** 원문을 그대로 보여 주는 블록과 서식. 읽고 쓰는 규칙은 markdown/RawMarkdown.ts에 있다 */

const element = (tag: string, attributes: Record<string, string>) => {
  const dom = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => dom.setAttribute(name, value));
  return { dom, contentDOM: dom };
};

/** 줄 전체가 모르는 표기인 블록 (HTML, 수식, 링크 정의) */
export const rawBlock = createBlockSpec(
  { type: 'rawBlock', propSchema: {}, content: 'plain' },
  {
    meta: { code: true, defining: true },
    experimental_keyboard: { enter: 'line-break' },
    render: () => element('pre', { 'data-raw-markdown': '', class: 'dd-raw-block' }),
  },
)();

/** 문장 안의 모르는 표기 */
export const rawInline = createStyleSpec(
  { type: 'rawInline', propSchema: 'boolean' },
  { render: () => element('span', { 'data-raw-markdown': '', class: 'dd-raw-inline' }) },
);

/** 원본에 역슬래시가 있던 글자 */
export const escape = createStyleSpec({ type: 'escape', propSchema: 'boolean' }, { render: () => element('span', { 'data-escape': '' }) });
