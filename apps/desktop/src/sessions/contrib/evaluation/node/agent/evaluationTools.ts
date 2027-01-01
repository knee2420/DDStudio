import { CompareMethod, CompareResult, Criterion, Evaluation, EvaluationId, Gap, Ref, Round, type TodoItem } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../../base/common/ids';
import { ITaskHostService } from '../../../../../platform/agentTasks/common/agentTasks';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { mergeTodos } from '../../../plan/common/whatIsLeft';
import { compareMethodsFor, describeCompareMethod, getCompareMethod } from '../../common/compareMethod';
import { IEvaluationHostService } from '../../common/evaluation';

registerAgentTool({
  id: 'compare.list',
  title: '견줄 수 있는 방법 묻기',
  description: '이 결과를 무엇으로 잴 수 있는지. 요청마다 알맞은 것을 고른다. 여기 없는 것은 document.capture나 reference.look으로 직접 보고 정한다',
  input: { refs: z.array(Ref).default([]) },
  output: { methods: z.array(CompareMethod.extend({ optionsSchema: z.record(z.string(), z.unknown()) })) },
  access: 'read',
  say: { doing: '무엇을 재 볼 수 있는지 보는 중', done: ({ methods }) => methods.map((method) => method.title).join(', ') || '잴 수 있는 것이 없음' },
  run: async (_, { refs }) => ({ methods: compareMethodsFor(refs).map(describeCompareMethod) }),
});

registerAgentTool({
  id: 'compare.run',
  title: '견주기',
  description: '정한 방법으로 센다. 잘됐는지는 알려 주지 않는다. options의 모양은 compare.list가 알려 준다. 문서는 { kind: "document", id: 문서의 주소 }로 가리킨다',
  input: { method: z.string(), refs: z.array(Ref).default([]), options: z.record(z.string(), z.unknown()).default({}) },
  output: { result: CompareResult },
  access: 'read',
  say: { doing: ({ method }) => `${getCompareMethod(method)?.title ?? '견주기'} 하는 중`, done: ({ result }) => Object.entries(result.counts).map(([name, count]) => `${name} ${count}`).join(' · ') },
  async run(accessor, { method: id, refs, options }, call) {
    const method = getCompareMethod(id);
    if (!method) throw new AppError('not_found', `없는 방법입니다: ${id}`, { hint: 'compare.list로 물어보세요' });
    if (!compareMethodsFor(refs).includes(method)) throw new AppError('invalid', `이 방법에는 ${method.needs.join(', ')}이(가) 있어야 합니다`);
    const parsed = z.object(method.options).safeParse(options);
    if (!parsed.success) throw new AppError('invalid', `options가 맞지 않습니다: ${parsed.error.issues.map((issue) => `${issue.path.map(String).join('.')} ${issue.message}`).join(', ')}`);
    for (const ref of refs) if (ref.kind === 'document') call.scope.requireRead(ref.id);
    const { counts, items } = await method.run(accessor, { refs, options: parsed.data }, call);
    call.report({ items: [...items].sort((a, b) => Number(a.ok) - Number(b.ok)).slice(0, 30).map(({ label, target, ok, note }) => ({ label, target, status: ok ? 'done' : 'blocked', note })) });
    return { result: { method: id, counts, items } };
  },
});

const sameCriteria = (a: readonly Criterion[], b: readonly Criterion[]) => JSON.stringify(a) === JSON.stringify(b);

registerAgentTool({
  id: 'evaluation.save',
  title: '평가와 결과 맡기기',
  description: '이 요청에 맞는 기준을 짜서 먼저 맡기고(round 없이), 결과를 낼 때마다 덜 된 점을 적는다. 덜 된 점은 할 일로 들어간다. 된 기준의 수는 본체가 센다. 기준을 바꾸면 까닭을 적어야 한다',
  input: {
    evaluationId: EvaluationId.nullable().default(null),
    criteria: z.array(Criterion).min(1).max(30),
    /** 전후 목록, 나란히, 표. 화면이 모르는 이름이면 목록으로 보인다 */
    show: z.string().default('list'),
    changeReason: z.string().nullable().default(null),
    round: Round.pick({ gaps: true, change: true, imageId: true }).nullable().default(null),
  },
  output: { evaluationId: EvaluationId, evaluation: Evaluation },
  access: 'record',
  say: {
    doing: '평가 적어 두는 중',
    done: ({ evaluation }, { round }) => {
      const last = evaluation.rounds.at(-1);
      return round && last ? `${last.number}번째 평가 · ${last.passed}/${last.total}${last.gaps.length > 0 ? ` · 덜 된 점 ${last.gaps.length}` : ''}` : `평가 기준 ${evaluation.criteria.length}개`;
    },
  },
  async run(accessor, { evaluationId, criteria, show, changeReason, round }, call) {
    const store = accessor.get(IEvaluationHostService);
    const previous = await store.ofTask(call.taskId);
    if (evaluationId !== null && previous?.evaluationId !== evaluationId) throw new AppError('not_found', '이 일의 평가가 아닙니다');
    if (new Set(criteria.map(({ id }) => id)).size !== criteria.length) throw new AppError('invalid', '기준의 번호가 겹칩니다');
    const changed = previous !== null && !sameCriteria(previous.criteria, criteria);
    if (changed && !changeReason) throw new AppError('invalid', '기준을 바꾼 까닭이 있어야 합니다', { hint: 'changeReason에 적으세요' });
    const rounds = [...(previous?.rounds ?? [])];
    if (round) {
      const missing = round.gaps.find((gap) => gap.criterionId !== null && !criteria.some(({ id }) => id === gap.criterionId));
      if (missing) throw new AppError('invalid', `없는 기준입니다: ${missing.criterionId}`);
      const failed = new Set(round.gaps.flatMap((gap) => gap.criterionId ?? []));
      rounds.push({ ...round, number: rounds.length + 1, passed: criteria.length - failed.size, total: criteria.length });
    }
    const evaluation: Evaluation = { evaluationId: previous?.evaluationId ?? createId('evaluation'), taskId: call.taskId, criteria, show, rounds };
    await store.save(evaluation);
    await accessor.get(ITaskHostService).update(call.taskId, (state) => ({
      ...state,
      run: {
        ...state.run,
        decisions: changed ? [...state.run.decisions, `평가 기준을 바꿈: ${changeReason}`] : state.run.decisions,
        todos: round ? mergeTodos(state.run.todos, gapTodos(state.run.todos, round.gaps)) : state.run.todos,
      },
    }));
    return { evaluationId: evaluation.evaluationId, evaluation };
  },
});

/** 덜 된 점은 할 일로. 다음 평가에서 사라진 것은 된 것이다 */
function gapTodos(todos: readonly TodoItem[], gaps: readonly Gap[]): TodoItem[] {
  const idOf = (gap: Gap) => `gap_${gap.id}`;
  const now = new Map(gaps.map((gap) => [idOf(gap), gap]));
  const solved = todos.filter((todo) => todo.id.startsWith('gap_') && !now.has(todo.id)).map((todo): TodoItem => (todo.status === 'dropped' ? todo : { ...todo, status: 'done' }));
  const open = gaps.map((gap): TodoItem => ({ id: idOf(gap), text: `${gap.what} → ${gap.fix}`, status: gap.level === 'cannot' ? 'dropped' : 'todo', reason: gap.level === 'cannot' ? gap.fix : null }));
  return [...solved, ...open];
}
