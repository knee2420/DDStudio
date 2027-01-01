import { CompareItem, RunRecord, Target, TaskId, TodoItem, Usage, type JobId } from 'contracts';
import { z } from 'zod';
import { onUnexpectedError } from '../../../../../base/common/event';
import { Disposable } from '../../../../../base/common/lifecycle';
import { baseName } from '../../../../../base/common/path';
import { IActivityHostService, ITaskHostService } from '../../../../../platform/agentTasks/common/agentTasks';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { hostContributions } from '../../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IJobHostService } from '../../../../../platform/jobs/common/jobs';
import { ISnapshotHostService } from '../../../../../platform/snapshots/common/snapshots';
import { IWorkspaceHostService } from '../../../../../platform/workspaces/common/workspaces';
import { IEvidenceHostService } from '../../../../../workbench/contrib/evidence/common/evidence';
import { IEvaluationHostService } from '../../../evaluation/common/evaluation';
import { mergeTodos, whatIsLeft } from '../../common/whatIsLeft';

/** 맡긴 일의 번호를 진행에 적는다. 이어 할 때 무엇이 돌고 있었는지 안다 */
class JobRecorder extends Disposable {
  constructor(jobs: IJobHostService, tasks: ITaskHostService) {
    super();
    const known = new Set<JobId>();
    this.register(
      jobs.onDidChange(({ job: { jobId }, owner }) => {
        if (!owner || known.has(jobId)) return;
        known.add(jobId);
        void tasks.update(owner.taskId, (state) => (state.run.jobIds.includes(jobId) ? state : { ...state, run: { ...state.run, jobIds: [...state.run.jobIds, jobId] } })).catch(onUnexpectedError);
      }),
    );
  }
}
hostContributions.register('jobRecorder', JobRecorder, [IJobHostService, ITaskHostService]);

registerAgentTool({
  id: 'task.save',
  title: '진행 적어 두기',
  description: '할 일 목록과 정한 것을 남긴다. 사람에게도 보인다. 반복이 한 바퀴 돌 때마다, 그리고 무엇을 하기로 정했을 때 적는다. 목록에서 뺀 할 일은 사라지지 않으니, 하지 않기로 했으면 dropped와 까닭을 적는다',
  input: { todos: z.array(TodoItem).max(200), decisions: z.array(z.string()).default([]), usage: Usage.nullable().default(null) },
  output: {},
  access: 'record',
  say: { doing: '적어 두는 중', done: (_, { todos }) => `여기까지 남겨 둠${todos.length > 0 ? ` · 할 일 ${todos.filter((todo) => todo.status === 'done').length}/${todos.length}` : ''}` },
  async run(accessor, { todos, decisions, usage }, call) {
    await accessor.get(ITaskHostService).update(call.taskId, (state) => ({
      ...state,
      run: { ...state.run, todos: mergeTodos(state.run.todos, todos), decisions: [...new Set([...state.run.decisions, ...decisions])], usage: usage ?? state.run.usage },
    }));
    return {};
  },
});

registerAgentTool({
  id: 'task.read',
  title: '남겨 둔 진행 받기',
  description: '이어 하는 일이면 먼저 읽는다. 시킨 말, 정한 것, 할 일, 그리고 그사이 바뀐 문서. 같은 대화의 앞선 일도 볼 수 있다',
  input: { taskId: TaskId },
  output: { run: RunRecord, changed: z.array(Target) },
  access: 'read',
  say: { doing: '앞의 진행 받는 중', done: ({ run, changed }) => `앞의 진행 받음 · 남은 일 ${run.todos.filter((todo) => todo.status === 'todo' || todo.status === 'doing').length}${changed.length > 0 ? ` · 그사이 바뀐 문서 ${changed.length}` : ''}` },
  async run(accessor, { taskId }, call) {
    const state = await accessor.get(ITaskHostService).get(taskId);
    if (!state || state.run.request.conversationId !== call.state.run.request.conversationId) throw new AppError('not_found', '이 대화에 없는 일입니다');
    const snapshots = accessor.get(ISnapshotHostService);
    const { files } = accessor.get(IWorkspaceHostService).require();
    const latest = new Map((await snapshots.list(taskId)).map((snapshot) => [snapshot.uri, snapshot]));
    const changed: Target[] = [];
    for (const { uri, version } of latest.values()) {
      if (version === null || !call.scope.canRead(uri)) continue;
      const now = (await files.exists(uri)) ? (await files.readBytes(uri)).version : null;
      if (now !== version) changed.push({ uri, sourceId: null, snapshotId: null, anchor: null, label: now === null ? `${baseName(uri)} · 없어짐` : baseName(uri) });
    }
    return { run: state.run, changed };
  },
});

registerAgentTool({
  id: 'task.finish',
  title: '끝내도 되는지 묻기',
  description: '끝내기 전에 꼭 부른다. 남은 것이 있으면 하고 나서 다시 묻는다. 못 하는 것이면 할 일을 dropped로 바꾸고 까닭을 적는다',
  input: { todos: z.array(TodoItem).max(200).default([]) },
  output: { ok: z.boolean(), left: z.array(CompareItem) },
  access: 'read',
  say: {
    doing: '끝내도 되는지 보는 중',
    done: ({ ok, left }) => {
      if (ok) return '끝내도 됨';
      const counts = new Map<string, number>();
      for (const { note } of left) counts.set(note!, (counts.get(note!) ?? 0) + 1);
      return `아직 · ${[...counts].map(([note, count]) => `${note} ${count}`).join(', ')}`;
    },
  },
  async run(accessor, { todos }, call) {
    const jobs = accessor.get(IJobHostService);
    const { run } = await accessor.get(ITaskHostService).update(call.taskId, (state) => ({ ...state, run: { ...state.run, todos: mergeTodos(state.run.todos, todos) } }));
    const left = whatIsLeft({
      todos: run.todos,
      agents: run.agents,
      jobs: (await Promise.all(run.jobIds.map((jobId) => jobs.get(jobId)))).flatMap((found) => found?.job ?? []),
      activities: await accessor.get(IActivityHostService).list(call.taskId),
      claims: await accessor.get(IEvidenceHostService).claims({ taskId: call.taskId }),
      evaluation: await accessor.get(IEvaluationHostService).ofTask(call.taskId),
    });
    call.report({ items: left.slice(0, 30).map(({ label, target, note }) => ({ label, target, status: 'queued', note })) });
    return { ok: left.length === 0, left };
  },
});
