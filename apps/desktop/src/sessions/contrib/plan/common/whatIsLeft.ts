import type { Activity, Claim, CompareItem, Evaluation, JobInfo, RunRecord, TodoItem } from 'contracts';
import { baseName } from '../../../../base/common/path';

export interface FinishCheck {
  todos: readonly TodoItem[];
  agents: RunRecord['agents'];
  jobs: readonly JobInfo[];
  /** 차례대로 */
  activities: readonly Activity[];
  claims: readonly Claim[];
  evaluation: Evaluation | null;
}

const EDITS = new Set(['document.applyBlocks', 'document.applyNodes']);
const LOOKS = new Set(['document.read', 'document.inspectBlocks', 'document.find', 'document.capture', 'compare.run']);
const finished = (activity: Activity) => activity.status === 'done' || activity.status === 'partial';

/** 끝내기 전에 남은 것을 센다. 잘했는지는 보지 않는다 */
export function whatIsLeft({ todos, agents, jobs, activities, claims, evaluation }: FinishCheck): CompareItem[] {
  const left: CompareItem[] = [];
  const add = (label: string, note: string, extra: Partial<CompareItem> = {}) => left.push({ label, refs: [], target: null, ok: false, note, ...extra });

  for (const todo of todos) {
    if (todo.status === 'todo' || todo.status === 'doing') add(todo.text, '끝나지 않은 할 일');
    else if (todo.status === 'dropped' && !todo.reason) add(todo.text, '하지 않기로 한 까닭이 없음');
  }
  for (const agent of agents) if (agent.parentId !== null && ['working', 'waiting'].includes(agent.status)) add(agent.name, '아직 하는 보조');
  for (const job of jobs) if (job.status === 'queued' || job.status === 'running') add(job.kind, `뒤에서 도는 일 · ${job.done ?? 0}/${job.total ?? '?'}`);
  for (const activity of activities) if (activity.status === 'asking') add(activity.ask?.text ?? activity.text, '받지 못한 답');

  const edits = activities.filter((activity) => EDITS.has(activity.command) && finished(activity));
  for (const uri of new Set(edits.flatMap((edit) => edit.target?.uri ?? []))) {
    const last = Math.max(...edits.filter((edit) => edit.target?.uri === uri).map((edit) => edit.seq));
    // 견주기는 문서 여럿을 한 번에 보므로 어느 문서의 것인지 줄의 항목에서 찾는다
    const seen = activities.some((each) => LOOKS.has(each.command) && finished(each) && each.seq > last && (each.target?.uri === uri || each.items.some((item) => item.target?.uri === uri)));
    if (!seen) add(baseName(uri), '고치고 다시 읽지 않음', { target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) } });
  }
  for (const claim of claims) if (claim.needs && claim.state === 'open') add(claim.text.slice(0, 60), '판정 없는 주장', { refs: [{ kind: 'claim', id: claim.claimId }], target: claim.target });

  if (evaluation) {
    const judged = Math.max(-1, ...activities.filter((each) => each.command === 'evaluation.save' && finished(each)).map((each) => each.seq));
    if (evaluation.rounds.length === 0) add('평가', '기준만 짜고 평가하지 않음');
    else if (edits.some((edit) => edit.seq > judged)) add('평가', '마지막 평가 뒤에 고친 것이 있음');
  }
  return left;
}

/** 에이전트가 적은 목록에서 빠진 할 일은 남겨 둔다. 말없이 사라지지 않게 한다 */
export const mergeTodos = (known: readonly TodoItem[], given: readonly TodoItem[]): TodoItem[] => [...given, ...known.filter((todo) => !given.some((each) => each.id === todo.id))];
