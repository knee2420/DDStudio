import type { TaskId } from 'contracts';
import { useEffect, useState } from 'react';
import { onUnexpectedError } from '../../../../base/common/event';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { WatchWebPages, WebPagesChanged } from '../../../../workbench/contrib/webPages/common/webPages';

/** 이 일이 숨은 창에 열어 둔 페이지의 수. 화면이 새로 떠도 본체에 물어 안다 */
export function usePageCount(taskId: TaskId): number {
  const channel = useService(IWorkbenchChannel);
  const [count, setCount] = useState(0);
  useEffect(() => {
    let isKnown = false;
    const changes = channel.on(WebPagesChanged, (changed) => {
      if (changed.taskId !== taskId) return;
      isKnown = true;
      setCount(changed.count);
    });
    // 묻는 사이에 온 소식이 더 새것이다
    channel.call(WatchWebPages, { taskId, pageId: null, imageWidth: 0 }).then(({ pages }) => !isKnown && setCount(pages.length), onUnexpectedError);
    return () => {
      isKnown = true;
      changes.dispose();
    };
  }, [channel, taskId]);
  return count;
}
