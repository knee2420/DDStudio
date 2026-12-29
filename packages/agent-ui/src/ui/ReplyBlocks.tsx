import { useContext, useState, type PointerEvent, type ReactNode } from 'react';
import type { ChatMessage } from '../headless/types';
import { sectionOf } from '../headless/replyBlocks';
import { SlotsContext, type ReplyBlock } from './context';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const BLOCKS = `.agent-markdown :is(${HEADINGS}, p, li)`;
export const textOfReply = (message: ChatMessage): string => message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n\n');

/** 답의 제목·문단·항목에 마우스를 올리면 그 옆에 앱이 준 단추를 띄운다 */
export function ReplyBlocks({ message, children }: { message: ChatMessage | undefined; children: ReactNode }) {
  const { renderBlockAction } = useContext(SlotsContext);
  const [found, setFound] = useState<{ block: ReplyBlock; top: number } | null>(null);
  if (!renderBlockAction || !message?.end) return children;
  const find = ({ target, currentTarget: root }: PointerEvent<HTMLElement>) => {
    const hit = target instanceof Element && root.contains(target) ? target.closest<HTMLElement>(BLOCKS) : null;
    // 항목 안의 문단은 항목으로 본다
    const element = hit?.closest<HTMLElement>('li') ?? hit;
    if (!element || !root.contains(element)) return;
    const isHeading = element.matches(HEADINGS);
    const block: ReplyBlock = {
      kind: isHeading ? 'section' : element.matches('li') ? 'item' : 'paragraph',
      read: () => (isHeading ? sectionOf(textOfReply(message), [...root.querySelectorAll(`.agent-markdown :is(${HEADINGS})`)].indexOf(element)) : element.innerText.trim()),
    };
    setFound({ block, top: element.getBoundingClientRect().top - root.getBoundingClientRect().top });
  };
  return (
    <div className="agent-reply-blocks" onPointerOver={find} onPointerLeave={() => setFound(null)}>
      {children}
      {found && <div className="agent-block-action" style={{ top: found.top }}>{renderBlockAction(found.block)}</div>}
    </div>
  );
}
