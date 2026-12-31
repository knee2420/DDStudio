import type { TaskId } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { WatchWeb } from '../common/webWatch';
import { usePageCount } from './useWebPages';

/** 숨은 창이 있는 동안만 보인다. 저절로 열지 않는다 */
export function WebWatchTray({ taskId }: { taskId: TaskId }) {
  const count = usePageCount(taskId);
  const commands = useService(ICommandService);
  if (count === 0) return null;
  return (
    <section className="app-web-watch-tray" aria-label="숨은 창에서 보는 웹 페이지">
      <Icon name="globe" size={14} />
      <span>뒤에서 웹 페이지 {count}개를 보는 중</span>
      <Button size="xs" variant="ghost" title="에이전트가 보는 화면을 옆 칸에서 봅니다. 하는 일은 그대로 이어집니다" onClick={() => commands.run(WatchWeb, { taskId })}><Icon name="eye" size={12} />지켜보기</Button>
    </section>
  );
}
