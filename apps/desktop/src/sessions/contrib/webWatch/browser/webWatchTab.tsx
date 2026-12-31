import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { onUnexpectedError } from '../../../../base/common/event';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { WatchWebPages, type WatchedPage, type WatchFrame } from '../../../../workbench/contrib/webPages/common/webPages';
import { StatusIcon } from '../../../browser/activityRow';
import { ITaskViewService } from '../../../services/tasks/common/tasks';
import { usePageCount } from './useWebPages';

/** 앞의 화면이 온 뒤 이만큼 쉬었다가 다음 것을 부탁한다. 늦으면 저절로 뜸해진다 */
const EVERY_MS = 1_000;
const IMAGE_WIDTH = 1_024;
const DID: Readonly<Record<NonNullable<WatchFrame['touch']>['kind'], string>> = { click: '누름', hover: '가리킴', type: '글 적음', select: '고름', press: '키 누름' };

interface Shown {
  url: string;
  pageId: string;
  width: number;
  height: number;
}
const nameOf = ({ title, url }: WatchedPage) => title || URL.parse(url)?.host || '여는 중';

/** 칸이 실제로 보이는 동안만 true. 다른 탭 뒤에 있거나 창을 내려놓으면 false */
function useIsShown() {
  const ref = useRef<HTMLDivElement>(null);
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => setShown(entries.at(-1)!.isIntersecting));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, isShown] as const;
}

/** 숨은 창의 지금 모습. 보기만 하고, 눌러도 페이지에 닿지 않는다 */
export function WebWatchTab({ params }: { params: Readonly<Record<string, unknown>> }) {
  const taskId = String(params['taskId']);
  const channel = useService(IWorkbenchChannel);
  const count = usePageCount(taskId);
  const { activities } = useObservable(useService(ITaskViewService).viewOf(taskId));
  const [ref, isShown] = useIsShown();
  /** null이면 지금 일하는 페이지를 따라간다 */
  const [picked, setPicked] = useState<string | null>(null);
  const [pages, setPages] = useState<readonly WatchedPage[]>([]);
  const [touch, setTouch] = useState<WatchFrame['touch']>(null);
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!isShown) return;
    let isOver = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      const { pages: open, frame } = await channel.call(WatchWebPages, { taskId, pageId: picked, imageWidth: IMAGE_WIDTH });
      if (isOver) return;
      setPages(open);
      if (picked !== null && !open.some(({ pageId }) => pageId === picked)) setPicked(null);
      setTouch(frame?.touch ?? null);
      if (frame?.image) setShown({ url: URL.createObjectURL(new Blob([new Uint8Array(frame.image)], { type: 'image/jpeg' })), pageId: frame.pageId, width: frame.width, height: frame.height });
      // 찍지 못한 다른 페이지를 앞 페이지의 모습으로 보이지 않는다
      else if (frame) setShown((last) => (last?.pageId === frame.pageId ? last : null));
      if (open.length > 0) timer = setTimeout(again, EVERY_MS);
    };
    const again = () => void look().catch(onUnexpectedError);
    again();
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
  }, [channel, taskId, picked, isShown, count]);
  // 지난 화면은 쌓지 않는다
  useEffect(() => () => void (shown && URL.revokeObjectURL(shown.url)), [shown]);

  const isOpen = pages.length > 0;
  const now = pages.find(({ pageId }) => pageId === (picked ?? shown?.pageId)) ?? pages[0];
  const doing = activities.findLast(({ command }) => command.startsWith('web.'));
  return (
    <div className="app-web-watch" ref={ref}>
      <header>
        {pages.length > 1 && (
          <div role="group" aria-label="볼 페이지">
            <Button size="xs" variant={picked === null ? 'subtle' : 'ghost'} aria-pressed={picked === null} onClick={() => setPicked(null)}>지금 일하는 곳</Button>
            {pages.map((page) => <Button key={page.pageId} className="app-web-watch-page" size="xs" variant={picked === page.pageId ? 'subtle' : 'ghost'} aria-pressed={picked === page.pageId} title={page.url} onClick={() => setPicked(page.pageId)}>{nameOf(page)}</Button>)}
          </div>
        )}
        {now && <p title={now.url}><b>{nameOf(now)}</b> <small>{now.url}{now.signedIn && ' · 내 로그인으로 봄'}</small></p>}
        {isOpen && doing && <p><StatusIcon status={doing.status} /> {doing.text}{touch && <small> 「{touch.name}」 {touch.waiting ? '허락을 기다림' : DID[touch.kind]}</small>}</p>}
      </header>
      {now?.held && <p className="app-web-watch-note">지금은 사람에게 넘긴 창에서 하고 있어 여기에는 보이지 않습니다</p>}
      {shown && !now?.held && (
        <figure data-over={!isOpen || undefined}>
          <img src={shown.url} alt="에이전트가 보는 화면" draggable={false} />
          {isOpen && touch?.at && <span className="app-web-watch-touch" data-waiting={touch.waiting || undefined} style={{ left: `${(touch.at.x / shown.width) * 100}%`, top: `${(touch.at.y / shown.height) * 100}%` }} />}
        </figure>
      )}
      {!isOpen && <p className="app-web-watch-note">{shown ? '페이지를 닫았습니다. 마지막으로 본 화면입니다' : '지금 뒤에서 보는 웹 페이지가 없습니다'}</p>}
      {isOpen && !shown && !now?.held && <p className="app-web-watch-note">화면을 기다리는 중입니다</p>}
    </div>
  );
}
