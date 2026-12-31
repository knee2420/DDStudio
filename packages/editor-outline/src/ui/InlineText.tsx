import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { InlineToken } from '../core';
import { useOutline } from './context';

/** 견준 모습에서 달라진 낱말. 자리는 원래 글자의 몇 번째인지로 센다 */
export interface WordMarks {
  /** 이쪽에만 있는 낱말을 감쌀 요소 */
  name: 'ins' | 'del';
  words: Array<{ from: number; to: number }>;
  /** 상대편에만 있던 글. 그 자리에 끼워 보인다 */
  gone: Array<{ at: number; text: string }>;
}

/** 편집하지 않을 때 보이는 글자. 링크·태그·굵게 같은 것을 모양으로 보인다. */
export function InlineText({ tokens, marks }: { tokens: InlineToken[]; marks?: WordMarks }) {
  const { host } = useOutline();
  return tokens.map((token, index) => {
    const at = token.start;
    const text = marks ? marked(token, tokens[index - 1], index === tokens.length - 1, marks) : token.text;
    let content: ReactNode;
    if (!('target' in token)) {
      content = token.kind === 'code' ? <code data-at={at}>{text}</code> : <span data-at={at}>{text}</span>;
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
          {text}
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

/** 조각 하나의 글에서 달라진 낱말을 감싸고, 사라진 글을 제자리에 끼운다 */
function marked({ start, text }: InlineToken, before: InlineToken | undefined, isLast: boolean, { name: Tag, words, gone }: WordMarks): ReactNode[] {
  const end = start + text.length;
  // 기호는 화면에 없다. 기호 사이에서 사라진 글은 바로 다음 조각의 앞에 놓는다
  const from = before ? before.start + before.text.length : -1;
  const here = gone.filter(({ at }) => (before ? at >= from : true) && (isLast || at < end));
  const cuts = [...new Set([start, end, ...words.flatMap((word) => [word.from, word.to]), ...here.map(({ at }) => at)].map((at) => Math.min(Math.max(at, start), end)))].sort((a, b) => a - b);
  return cuts.flatMap((cut, index) => {
    const piece = text.slice(cut - start, (cuts[index + 1] ?? end) - start);
    return [
      ...here.filter(({ at }) => Math.min(Math.max(at, start), end) === cut).map((found) => <del key={`gone:${found.at}`}>{found.text}</del>),
      piece && (words.some((word) => word.from <= cut && cut < word.to) ? <Tag key={cut}>{piece}</Tag> : piece),
    ];
  });
}

/** 보이는 글자의 누른 자리가 원래 글자의 몇 번째인지 */
export function sourceOffsetAt(x: number, y: number): number | null {
  const position = document.caretPositionFromPoint(x, y);
  const leaf = position?.offsetNode.parentElement?.closest<HTMLElement>('[data-at]');
  return leaf ? Number(leaf.dataset.at) + position!.offset : null;
}
