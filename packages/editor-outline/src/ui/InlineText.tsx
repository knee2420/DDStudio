import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { InlineToken } from '../core';
import { useOutline } from './context';

/** 편집하지 않을 때 보이는 글자. 링크·태그·굵게 같은 것을 모양으로 보인다. */
export function InlineText({ tokens }: { tokens: InlineToken[] }) {
  const { host } = useOutline();
  return tokens.map((token) => {
    const at = token.start;
    let content: ReactNode;
    if (!('target' in token)) {
      content = token.kind === 'code' ? <code data-at={at}>{token.text}</code> : <span data-at={at}>{token.text}</span>;
    } else {
      const { target } = token;
      const open = (event: MouseEvent | KeyboardEvent) => {
        event.preventDefault();
        event.stopPropagation();
        host.openLink?.(target);
      };
      content = (
        <span
          data-at={at}
          role="link"
          tabIndex={-1}
          title={target}
          className="dd-outline-link"
          data-kind={token.kind}
          onMouseDown={(event) => event.preventDefault()}
          onClick={open}
          onMouseOver={(event) => host.hoverLink?.(target, event.currentTarget, event.nativeEvent)}
        >
          {token.text}
        </span>
      );
    }
    for (const style of token.styles) {
      const Tag = ({ bold: 'strong', italic: 'em', strike: 's', highlight: 'mark' } as const)[style];
      content = <Tag>{content}</Tag>;
    }
    return <Fragment key={at}>{content}</Fragment>;
  });
}

/** 보이는 글자의 누른 자리가 원래 글자의 몇 번째인지 */
export function sourceOffsetAt(x: number, y: number): number | null {
  const position = document.caretPositionFromPoint(x, y);
  const leaf = position?.offsetNode.parentElement?.closest<HTMLElement>('[data-at]');
  return leaf ? Number(leaf.dataset.at) + position!.offset : null;
}
