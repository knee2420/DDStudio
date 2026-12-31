// 시킨 일
import { z } from 'zod';
import { ReviewSummary } from './document';
import { AgentId, ClaimId, ConversationId, JobId, SnapshotId, SourceId, TaskId } from './ids';
import { Target, Uri } from './places';

/** 찾기 조건 */
export const FindOptions = z.object({
  /** 찾을 말 */
  text: z.string(),
  /** 바꿀 말 */
  replacement: z.string().nullable().default(null),
  /** 대소문자 */
  matchCase: z.boolean(),
  /** 전체 단어 */
  wholeWord: z.boolean(),
  /** 정규식 */
  regex: z.boolean(),
});
export type FindOptions = z.infer<typeof FindOptions>;

/** 자료의 수 */
export const SourceStats = z.object({
  /** 자료 수 */
  files: z.number(),
  /** 쪽 수 */
  pages: z.number(),
});
export type SourceStats = z.infer<typeof SourceStats>;

/** 붙인 것 하나 */
export const ContextItem = z.object({
  /** 붙인 것의 번호 */
  id: z.string(),
  /** 붙인 것의 종류. 등록해서 늘린다 */
  kind: z.string(),
  /** 고칠 곳, 확인할 글, 본보기, 재료, 지킬 규칙 */
  role: z.enum(['edit', 'verify', 'reference', 'material', 'rule']),
  /** 어디인지 */
  target: Target,
  /** 조각에 보일 짧은 글 */
  preview: z.string(),
  /** 재료일 때. 이것만 볼지, 이것부터 볼지 */
  use: z.enum(['only', 'first']).nullable().default(null),
  /** 폴더일 때. 자료와 쪽의 수 */
  stats: SourceStats.nullable().default(null),
  /** 블록으로 골랐을 때. 몇 개인지 */
  blocks: z.int().positive().nullable().default(null),
  /** 찾아 바꾸기일 때. 찾을 말과 조건 */
  find: FindOptions.nullable().default(null),
});
export type ContextItem = z.infer<typeof ContextItem>;

/** 한도 */
export const Limits = z.object({
  /** 시간 */
  minutes: z.number(),
  /** 도는 횟수 */
  rounds: z.number(),
  /** 비용 */
  cost: z.number().nullable().default(null),
});
export type Limits = z.infer<typeof Limits>;

/** 고칠 권한 */
export const Permission = z.enum(['read_only', 'ask', 'allow_edits']);
export type Permission = z.infer<typeof Permission>;

/** 도구 실행 자율권: auto는 일하는 도중 멈추지 않고 실행하고, ask는 민감·파일 변경 도구마다 묻는다 */
export const ExecutionPolicy = z.enum(['auto', 'ask']);
export type ExecutionPolicy = z.infer<typeof ExecutionPolicy>;

/** 결과물 반영 방식: review는 검토·승인 후 디스크에 확정하고, immediate는 바로 확정한다 */
export const ApprovalPolicy = z.enum(['review', 'immediate']);
export type ApprovalPolicy = z.infer<typeof ApprovalPolicy>;

/** 볼 수 있는 범위 */
export const Scope = z.object({
  /** 볼 수 있는 폴더와 문서. 비면 작업 폴더 전체 */
  uris: z.array(Uri),
  /** 켜면 uris가 비어 있어도 전체로 보지 않는다. 적은 것과 붙인 것만 본다 */
  onlyListed: z.boolean().default(false),
  /** 붙인 작업 폴더 밖의 자료 */
  sourceIds: z.array(SourceId),
  /** 웹을 봐도 되는지 */
  web: z.enum(['off', 'ask', 'on']),
});
export type Scope = z.infer<typeof Scope>;

/** 사람이 앱에서 보고 있는 웹 탭. 본문은 없고, 주소는 `?` 뒤를 뗀 것이다 */
export const OpenPage = z.object({
  tabId: z.string(),
  title: z.string(),
  address: z.string(),
  /** 화면에 보이고 있는지. 뒤에 가려진 탭이면 false */
  shown: z.boolean(),
});
export type OpenPage = z.infer<typeof OpenPage>;

/** 맡길 일 한 묶음 */
export const TaskRequest = z.object({
  /** 작업 번호 */
  taskId: TaskId,
  /** 어느 대화인지 */
  conversationId: ConversationId,
  /** 시킨 말 */
  prompt: z.string(),
  /** 붙인 것 */
  context: z.array(ContextItem),
  /** 지금 보는 문서 */
  activeDocument: Uri.nullable().default(null),
  /** 열린 탭 */
  openDocuments: z.array(Uri),
  /** 열린 웹 탭 */
  openPages: z.array(OpenPage).default([]),
  /** 맡겨 둔 사본 */
  snapshotIds: z.array(SnapshotId),
  /** 판정 하나만 다시 볼 때 */
  claimId: ClaimId.nullable().default(null),
  /** 사람이 「항상 허용」한 것. 다시 묻지 않는다 */
  allowed: z.array(z.string()),
  /** 볼 수 있는 범위 */
  scope: Scope,
  /** 고쳐도 되는지 */
  permission: Permission,
  /** 도구 실행 자율권. 비우면 permission을 따른다 */
  execution: ExecutionPolicy.optional(),
  /** 결과물 반영 방식. 비우면 permission을 따른다 */
  approval: ApprovalPolicy.optional(),
  /** 한도 */
  limits: Limits,
  /** 앞에서 승인하고 거절한 것 */
  previousReview: z.array(ReviewSummary),
  /** 멈춘 일을 이어 하는지 */
  resume: z.boolean(),
});
export type TaskRequest = z.infer<typeof TaskRequest>;

/** 쓴 만큼 */
export const Usage = z.object({
  /** 지금까지 쓴 것 */
  minutes: z.number(),
  rounds: z.number(),
  cost: z.number(),
});
export type Usage = z.infer<typeof Usage>;

/** 일하는 중에 더한 말 */
export const Addition = z.object({
  /** 더한 말의 번호 */
  id: z.string(),
  /** 더한 말 */
  text: z.string(),
  /** 지금 바로, 또는 끝나면 */
  when: z.enum(['now', 'after']),
  /** 함께 짚은 자리 */
  context: z.array(ContextItem),
});
export type Addition = z.infer<typeof Addition>;

/** 보조에게 맡길 말 */
export const Brief = z.object({
  /** 무엇을 알아 올지 */
  goal: z.string(),
  /** 볼 것 */
  look: z.array(Target),
  /** 언제 끝나는지 */
  doneWhen: z.string(),
  /** 돌려줄 모양 */
  returns: z.string(),
  /** 이미 아는 것 */
  known: z.array(z.string()),
  /** 나눠 줄 한도 */
  limits: Limits,
});
export type Brief = z.infer<typeof Brief>;

/** 에이전트 하나 */
export const AgentInfo = z.object({
  /** 번호 */
  agentId: AgentId,
  /** 맡긴 쪽. 보조가 아니면 없음 */
  parentId: AgentId.nullable().default(null),
  /** 「보조 1」 */
  name: z.string(),
  /** 보조의 종류. 등록해서 늘린다 */
  kind: z.string(),
  /** 상태 */
  status: z.enum(['working', 'waiting', 'done', 'stopped', 'failed']),
});
export type AgentInfo = z.infer<typeof AgentInfo>;

/** 할 일 하나 */
export const TodoItem = z.object({
  /** 번호 */
  id: z.string(),
  /** 할 일 */
  text: z.string(),
  /** 남음, 하는 중, 됨, 하지 않기로 함 */
  status: z.enum(['todo', 'doing', 'done', 'dropped']),
  /** 하지 않기로 한 까닭 */
  reason: z.string().nullable().default(null),
});
export type TodoItem = z.infer<typeof TodoItem>;

/** 남겨 둔 진행 */
export const RunRecord = z.object({
  /** 시킨 일 그대로 */
  request: TaskRequest,
  /** 할 일 목록 */
  todos: z.array(TodoItem),
  /** 정한 것과 까닭 */
  decisions: z.array(z.string()),
  /** 맡긴 일 */
  jobIds: z.array(JobId),
  /** 보조 */
  agents: z.array(AgentInfo),
  /** 쓴 만큼 */
  usage: Usage,
  /** 일의 상태 */
  status: z.enum(['working', 'waiting', 'cut', 'done', 'stopped', 'failed']),
  /** 마지막으로 적은 시각 */
  updatedAt: z.number(),
});
export type RunRecord = z.infer<typeof RunRecord>;

/** 맡긴 일 하나 */
export const JobInfo = z.object({
  /** 번호 */
  jobId: JobId,
  /** 뜯어보기, 글자 인식, 웹 읽기 */
  kind: z.string(),
  /** local-store와 같은 값 */
  status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
  /** 몇 개 가운데 몇 개 */
  done: z.number().nullable().default(null),
  total: z.number().nullable().default(null),
  /** 에이전트가 정해 줄 것 */
  needs: z.enum(['identity', 'retry']).nullable().default(null),
});
export type JobInfo = z.infer<typeof JobInfo>;
