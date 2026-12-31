// 에이전트가 하는 일을 화면에 보이기
import { z } from 'zod';
import { ErrorShape } from './errors';
import { AgentId, AskId, CallId, ClaimId, EvaluationId, ImageId, MarkId, SourceId, TaskId } from './ids';
import { Target, Uri } from './places';
import { TodoItem } from './task';

/** 줄의 상태 */
export const ActivityStatus = z.enum(['queued', 'asking', 'running', 'retrying', 'done', 'partial', 'skipped', 'blocked', 'cancelled']);
export type ActivityStatus = z.infer<typeof ActivityStatus>;

/** 펼치면 보일 한 줄 */
export const ActivityItem = z.object({
  /** 문서 이름, 사이트 주소 */
  label: z.string(),
  /** 누르면 갈 곳 */
  target: Target.nullable().default(null),
  /** 저마다의 상태 */
  status: ActivityStatus,
  /** 덧붙일 말 */
  note: z.string().nullable().default(null),
  /** 에이전트가 본 화면 */
  imageId: ImageId.optional(),
});
export type ActivityItem = z.infer<typeof ActivityItem>;

/** 고를 것 하나 */
export const AskChoice = z.object({
  /** 번호 */
  id: z.string(),
  /** 이름 */
  label: z.string(),
  /** 설명 */
  detail: z.string(),
  /** 권하는 것인지 */
  recommended: z.boolean(),
});
export type AskChoice = z.infer<typeof AskChoice>;

/** 사람에게 묻는 것 */
export const Ask = z.object({
  /** 물음의 번호 */
  askId: AskId,
  /** 어느 일의 것인지 */
  taskId: TaskId,
  /** 허락, 물음, 한도 */
  kind: z.enum(['permission', 'question', 'limit']),
  /** 묻는 말. 허락이면 밖으로 보낼 말을 그대로 */
  text: z.string(),
  /** 묻는 까닭 */
  why: z.string(),
  /** 고를 것 */
  choices: z.array(AskChoice),
  /** 직접 써도 되는지 */
  allowText: z.boolean(),
});
export type Ask = z.infer<typeof Ask>;

/** 본체가 정말 한 일의 소식 */
export const Activity = z.object({
  /** 어느 줄인지. 같은 번호면 그 줄을 고친다 */
  callId: CallId,
  /** 묶음이면 윗줄 */
  parentCallId: CallId.nullable().default(null),
  /** 차례. 건너뛰면 화면이 빠진 것을 부탁한다 */
  seq: z.number(),
  /** 어느 일인지 */
  taskId: TaskId,
  /** 누가 불렀는지 */
  agentId: AgentId,
  /** command 이름 */
  command: z.string(),
  /** command 안의 단계. 「표 꺼내는 중」 */
  stage: z.string().nullable().default(null),
  /** 어디를 */
  target: Target.nullable().default(null),
  /** 상태 */
  status: ActivityStatus,
  /** 몇 개 가운데 몇 개 */
  done: z.number().nullable().default(null),
  total: z.number().nullable().default(null),
  /** 한 줄로 보일 말 */
  text: z.string(),
  /** 펼치면 보일 것 */
  items: z.array(ActivityItem),
  /** 사람의 답이 필요하면 */
  ask: Ask.nullable().default(null),
  /** 막히거나 못 한 까닭 */
  reason: z.string().nullable().default(null),
  /** 시각 */
  at: z.number(),
});
export type Activity = z.infer<typeof Activity>;

/** 에이전트가 하는 말 */
export const Progress = z.object({
  /** 어느 일인지 */
  taskId: TaskId,
  /** 누구의 말인지 */
  agentId: AgentId,
  /** 차례 */
  seq: z.number(),
  /** 내용의 종류 */
  kind: z.enum(['text', 'thinking', 'status', 'todos', 'claims', 'evaluation', 'gaps', 'result', 'done', 'stopped', 'failed']),
  /** 글. text, thinking, status, result */
  text: z.string().nullable().default(null),
  /** todos일 때 */
  todos: z.array(TodoItem).nullable().default(null),
  /** claims일 때 */
  claimIds: z.array(ClaimId).nullable().default(null),
  /** evaluation과 gaps일 때 */
  evaluationId: EvaluationId.nullable().default(null),
  /** 함께 가리키는 자리와 출처 */
  targets: z.array(Target),
  /** failed일 때 */
  error: ErrorShape.nullable().default(null),
});
export type Progress = z.infer<typeof Progress>;

/** 사람의 답 */
export const Answer = z.object({
  /** 어느 물음의 답인지 */
  askId: AskId,
  /** 고른 것 */
  choiceIds: z.array(z.string()),
  /** 직접 쓴 말 */
  text: z.string().nullable().default(null),
  /** 건너뛰었는지 */
  skipped: z.boolean(),
});
export type Answer = z.infer<typeof Answer>;

/** 이름 붙은 값 */
export const Field = z.object({
  /** 「언제」, 「숫자」 */
  name: z.string(),
  /** 아직 모르면 없음 */
  value: z.string().nullable().default(null),
  /** 그 값이 있는 원문의 자리 */
  target: Target.nullable().default(null),
  /** 빈칸, 같음, 다름, 원문에 없음 */
  state: z.enum(['empty', 'same', 'different', 'absent']),
});
export type Field = z.infer<typeof Field>;

/** 표시의 모양 */
export const MarkShape = z.enum(['highlight', 'underline', 'box', 'strike', 'bar', 'badge', 'blank', 'dim']);
export type MarkShape = z.infer<typeof MarkShape>;

/** 화면에 짚는 표시 */
export const ScreenMark = z.object({
  /** 표시 번호 */
  markId: MarkId,
  /** 어느 일의 것인지 */
  taskId: TaskId,
  /** 누가 짚었는지 */
  agentId: AgentId,
  /** 함께 다룰 묶음. 「바꿀 곳」, 「표」 */
  group: z.string().nullable().default(null),
  /** 어디에 */
  target: Target,
  /** 뜻. 등록해서 늘린다. 훑는 중, 주목, 예정, 바꿀 곳, 건너뜀, 애매함, 주장, 빈칸, 근거, 경고 */
  kind: z.string(),
  /** 모양 */
  shape: MarkShape,
  /** 색의 느낌. 실제 색은 design-kit이 정한다 */
  tone: z.enum(['info', 'success', 'warning', 'danger', 'muted']),
  /** 이름표 */
  label: z.string(),
  /** 한마디나 까닭 */
  note: z.string().nullable().default(null),
  /** 빈칸과 값 */
  fields: z.array(Field),
  /** 선으로 이을 표시 */
  linkTo: z.array(MarkId),
  /** 사람이 빼거나 한마디 할 수 있는지 */
  askable: z.boolean(),
});
export type ScreenMark = z.infer<typeof ScreenMark>;

/** 표시에 사람이 한 답 */
export const MarkAnswer = z.object({
  /** 여럿을 한 번에 */
  markIds: z.array(MarkId),
  /** 빼기, 넣기, 한마디 */
  action: z.enum(['exclude', 'include', 'comment']),
  /** 한마디 */
  text: z.string().nullable().default(null),
});
export type MarkAnswer = z.infer<typeof MarkAnswer>;

/** 파일 하나의 표시 */
export const FileMark = z.object({
  /** 작업 폴더 안의 파일이면 */
  uri: Uri.nullable().default(null),
  /** 작업 폴더 밖의 자료면 */
  sourceId: SourceId.nullable().default(null),
  /** 앞의 것이 먼저 보인다 */
  kind: z.enum(['failed', 'review', 'working', 'new', 'changed', 'marked']),
  /** 올려 보면 보일 말 */
  label: z.string(),
  /** 몇 곳인지 */
  count: z.number().nullable().default(null),
});
export type FileMark = z.infer<typeof FileMark>;
