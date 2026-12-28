import { z } from 'zod';

const Name = z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)*$/i, '이름표는 점으로 나눈 영문자와 숫자다');
/** null은 제한 없음 */
const Max = z.number().int().nonnegative().nullable();

export const Plan = z.object({
  id: z.string().min(1),
  /** 적지 않은 이름표는 바로 위를 따른다. `ai.web`이 없으면 `ai`, 맨 위에도 없으면 막힌다 */
  features: z.record(Name, z.boolean()),
  /** 적지 않은 개수는 0이다 */
  limits: z.record(Name, Max),
});
export type Plan = z.infer<typeof Plan>;

export const Catalog = z
  .object({
    /** 물을 수 있는 이름표 전부. 여기 없는 것을 물으면 막힌다 */
    features: z.array(Name),
    limits: z.array(Name),
    /** 낮은 것부터. 맨 앞은 로그인하지 않았거나 등급을 모를 때도 쓰는 바탕이다 */
    plans: z.array(Plan).min(1),
  })
  .superRefine(({ features, limits, plans }, context) => {
    const complain = (message: string) => context.addIssue({ code: 'custom', message });
    if (new Set(plans.map(({ id }) => id)).size !== plans.length) complain('같은 요금제가 두 번 있다');
    for (const plan of plans) {
      for (const name of Object.keys(plan.features)) if (!features.includes(name)) complain(`${plan.id}: 목록에 없는 이름표 ${name}`);
      for (const name of Object.keys(plan.limits)) if (!limits.includes(name)) complain(`${plan.id}: 목록에 없는 개수 ${name}`);
    }
  });
export type Catalog = z.infer<typeof Catalog>;

/** 요금표를 읽는다. 잘못 적은 이름이 있으면 던진다 */
export const defineCatalog = (input: Catalog): Catalog => Catalog.parse(input);
