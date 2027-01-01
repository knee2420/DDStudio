import type { TaskId, TodoItem } from 'contracts';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { StatusIcon } from '../../../browser/activityRow';
import { ITaskViewService } from '../../../services/tasks/common/tasks';

const STATUS = { todo: 'queued', doing: 'running', done: 'done', dropped: 'skipped' } as const satisfies Record<TodoItem['status'], string>;

/** 에이전트가 적어 둔 할 일. 멈춘 뒤에도 어디까지 했는지 남는다 */
export function TodoList({ taskId, running }: { taskId: TaskId; running: boolean }) {
  const todos = useObservable(useService(ITaskViewService).viewOf(taskId)).run?.todos ?? [];
  if (todos.length === 0) return null;
  const done = todos.filter((todo) => todo.status === 'done').length;
  const now = todos.find((todo) => todo.status === 'doing');
  return (
    <Disclosure className="app-todos" aria-label="할 일" summary={<span>할 일 <b>{done}/{todos.length}</b>{now && running && ` · ${now.text}`}</span>}>
      <ul>
        {todos.map(({ id, text, status, reason }) => (
          // 멈춘 일이 도는 것처럼 보이지 않게 한다
          <li key={id} data-status={status}><StatusIcon status={status === 'doing' && !running ? 'queued' : STATUS[status]} /><span>{text}{reason && <small> · {reason}</small>}</span></li>
        ))}
      </ul>
    </Disclosure>
  );
}
