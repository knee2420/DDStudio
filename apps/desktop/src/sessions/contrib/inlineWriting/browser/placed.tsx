import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import type { ScreenBox } from '../../../../editor/common/documentWriting';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWritingSessions } from '../common/writingSessions';
import type { WritingSession, WritingSessions } from './writingSession';

const GAP = 6;

export function useWritingSession(view: DocumentLayerProps['view']): WritingSession | null {
  const sessions = useService(IWritingSessions) as WritingSessions;
  const writing = useObservable(view.writing);
  return writing ? sessions.of(view) : null;
}

/** 글의 한 자리 아래에 놓인다. 글이 움직이면 따라가고, 아래가 모자라면 보이도록 내려 준다 */
export function Placed({ view, boxOf, at, children, ...rest }: { view: DocumentLayerProps['view']; boxOf: () => ScreenBox | null; /** 바뀌면 다시 잰다 */ at: unknown; children: ReactNode; className: string; role: string; 'aria-label': string }) {
  const own = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const read = useRef(boxOf);
  read.current = boxOf;
  useLayoutEffect(() => {
    const measure = () => {
      const box = read.current();
      if (!box) return;
      const outer = view.element.getBoundingClientRect();
      const width = own.current?.offsetWidth ?? 0;
      setPlace({ top: box.bottom - outer.top + view.element.scrollTop + GAP, left: Math.max(8, Math.min(box.left - outer.left, outer.width - width - 24)) });
    };
    measure();
    const layout = view.onDidLayout(measure);
    return () => layout.dispose();
  }, [view, at]);
  const isPlaced = place !== null;
  useEffect(() => {
    if (isPlaced) own.current?.scrollIntoView({ block: 'nearest' });
  }, [isPlaced]);
  return <div ref={own} {...rest} style={place ?? { visibility: 'hidden' }}>{children}</div>;
}
