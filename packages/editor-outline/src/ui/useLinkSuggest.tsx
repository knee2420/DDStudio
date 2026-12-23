import { useEffect, useId, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { wikilinkQueryAt, type NodeId } from '../core';
import { useOutline } from './context';
import { caretOffsetIn } from './dom';
import type { LinkSuggestion } from './host';

interface Typing {
  query: string;
  /** `[[` 가 시작하는 자리와 지금 캐럿 */
  start: number;
  caret: number;
  x: number;
  y: number;
}

/** `[[` 를 치면 뜨는 문서 후보. 초점은 입력칸에 둔 채 위아래와 Enter 로 고른다. */
export function useLinkSuggest(input: RefObject<HTMLDivElement | null>, nodeId: NodeId) {
  const { store, host, t } = useOutline();
  const { findLinks, onError } = host;
  const listId = useId();
  const [typing, setTyping] = useState<Typing | null>(null);
  const [found, setFound] = useState<LinkSuggestion[]>([]);
  const [active, setActive] = useState(0);
  const query = typing?.query;

  useEffect(() => {
    if (query === undefined || !findLinks) return;
    let stale = false;
    // 늦게 온 옛 답은 버린다
    Promise.resolve()
      .then(() => findLinks(query))
      .then((links) => {
        if (stale) return;
        setFound(links);
        setActive(0);
      })
      .catch((error: unknown) => !stale && (setFound([]), (onError ?? console.error)(error)));
    return () => void (stale = true);
  }, [query, findLinks, onError]);

  const close = () => {
    setTyping(null);
    setFound([]);
  };

  /** 글자가 바뀔 때마다 부른다. */
  const update = () => {
    const element = input.current;
    if (!element || !findLinks) return;
    const caret = caretOffsetIn(element);
    const link = wikilinkQueryAt(element.textContent ?? '', caret);
    if (!link) return close();
    const rect = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    setTyping({ ...link, caret, x: rect.left, y: rect.bottom });
  };

  const choose = ({ target }: LinkSuggestion) => {
    if (!typing) return;
    const text = input.current?.textContent ?? '';
    const link = `[[${target}]]`;
    const rest = text.slice(typing.caret).replace(/^\]\]/, '');
    store.getState().updateText(nodeId, text.slice(0, typing.start) + link + rest);
    store.getState().setFocus(nodeId, typing.start + link.length);
    close();
  };

  const isOpen = typing !== null && found.length > 0;
  /** 후보 목록이 이 키를 썼으면 true */
  const handleKey = (event: KeyboardEvent): boolean => {
    if (!isOpen) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      setActive((active + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') choose(found[active]);
    else if (event.key === 'Escape') close();
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const popup =
    isOpen &&
    createPortal(
      <div
        id={listId}
        role="listbox"
        aria-label={t('linkSuggest')}
        data-outline-overlay
        className="dd-outline-suggest"
        style={{ left: Math.min(typing.x, window.innerWidth - 300), top: Math.min(typing.y + 4, window.innerHeight - 260) }}
        onMouseDown={(event) => event.preventDefault()}
      >
        {found.map((link, index) => (
          <div
            key={link.target}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            ref={index === active ? (element) => element?.scrollIntoView({ block: 'nearest' }) : undefined}
            onClick={() => choose(link)}
          >
            <span>{link.label}</span>
            {link.detail && <small>{link.detail}</small>}
          </div>
        ))}
      </div>,
      document.body
    );

  return { update, handleKey, close, popup, activeId: isOpen ? `${listId}-${active}` : undefined };
}
