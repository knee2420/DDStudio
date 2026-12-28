// 견주기와 평가
import { z } from 'zod';
import { EvaluationId, ImageId, TaskId } from './ids';
import { Ref, Target } from './places';

/** 기준 하나 */
export const Criterion = z.object({
  /** 번호 */
  id: z.string(),
  /** 무엇이 되면 된 것인지 */
  text: z.string(),
  /** 꼭인지, 되면 좋은지 */
  must: z.boolean(),
  /** 견줄 것. 본보기, 처음의 글, 자료 */
  against: Ref.nullable().default(null),
  /** 견주는 방법. 등록해서 늘린다 */
  method: z.string(),
});
export type Criterion = z.infer<typeof Criterion>;

/** 덜 된 점 하나 */
export const Gap = z.object({
  /** 번호 */
  id: z.string(),
  /** 무엇이 */
  what: z.string(),
  /** 어떻게 고칠지 */
  fix: z.string(),
  /** 어디가 */
  target: Target.nullable().default(null),
  /** 어느 기준의 것인지 */
  criterionId: z.string().nullable().default(null),
  /** 꼭, 되면 좋음, 고칠 수 없음 */
  level: z.enum(['must', 'nice', 'cannot']),
});
export type Gap = z.infer<typeof Gap>;

/** 평가 한 번 */
export const Round = z.object({
  /** 몇 번째인지 */
  number: z.number(),
  /** 된 기준 */
  passed: z.number(),
  /** 모든 기준 */
  total: z.number(),
  /** 덜 된 점 */
  gaps: z.array(Gap),
  /** 앞보다 무엇이 나아졌는지 */
  change: z.string().nullable().default(null),
  /** 그때의 모습 */
  imageId: ImageId.nullable().default(null),
});
export type Round = z.infer<typeof Round>;

/** 이 요청의 평가 */
export const Evaluation = z.object({
  /** 번호 */
  evaluationId: EvaluationId,
  /** 어느 일의 것인지 */
  taskId: TaskId,
  /** 기준들 */
  criteria: z.array(Criterion),
  /** 보일 모습. 등록해서 늘린다 */
  show: z.string(),
  /** 지금까지의 평가 */
  rounds: z.array(Round),
});
export type Evaluation = z.infer<typeof Evaluation>;

/** 견준 것 하나 */
export const CompareItem = z.object({
  /** 이름 */
  label: z.string(),
  /** 어느 것들인지 */
  refs: z.array(Ref),
  /** 어디인지 */
  target: Target.nullable().default(null),
  /** 되었는지 */
  ok: z.boolean(),
  /** 까닭 */
  note: z.string().nullable().default(null),
});
export type CompareItem = z.infer<typeof CompareItem>;

/** 견준 결과 */
export const CompareResult = z.object({
  /** 견준 방법 */
  method: z.string(),
  /** 이름 붙은 수. 바뀜 17, 남음 4 */
  counts: z.record(z.string(), z.number()),
  /** 하나하나 */
  items: z.array(CompareItem),
});
export type CompareResult = z.infer<typeof CompareResult>;
