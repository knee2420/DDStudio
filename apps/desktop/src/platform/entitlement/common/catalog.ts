import { defineCatalog } from 'entitlement';
import { FEATURES, LIMITS, type Feature, type Limit } from './features';

export type PlanId = 'free' | 'basic' | 'pro' | 'premium';

/** 요금표. 이름과 숫자는 아직 임시다. 낮은 것부터 적는다 */
export const PLANS: readonly { id: PlanId; title: string; detail: string; only: Feature[]; limits: Record<Limit, number | null> }[] = [
  { id: 'free', title: '무료', detail: '문서를 열고, 쓰고, 버전을 저장합니다', only: [], limits: { vaults: 1 } },
  { id: 'basic', title: '베이직', detail: '에이전트와 자료, 댓글을 씁니다', only: ['ai.composer', 'ai.inline', 'ai.review', 'ai.parallel', 'ai.files', 'backend.acp', 'comments', 'notes', 'marks', 'library', 'citations', 'reader', 'webViewer', 'webCrawl', 'webAnalysis', 'office', 'convert', 'scaffold', 'noteGraph', 'export', 'templates'], limits: { vaults: 5 } },
  { id: 'pro', title: '프로', detail: '작업 폴더를 더 많이 둡니다', only: [], limits: { vaults: 10 } },
  { id: 'premium', title: '프리미엄', detail: '모델과 작업 폴더에 제한이 없습니다', only: ['backend.api'], limits: { vaults: null } },
];
export const planTitle = (id: string | null): string => PLANS.find((plan) => plan.id === id)?.title ?? '요금제';

/** 위 요금제는 아래 요금제에서 되는 것을 모두 가진다 */
export const catalog = defineCatalog({
  features: Object.keys(FEATURES),
  limits: Object.keys(LIMITS),
  plans: PLANS.map(({ id, limits }, index) => ({
    id,
    limits,
    features: Object.fromEntries(PLANS.slice(0, index + 1).flatMap((plan) => plan.only.map((name) => [name, true]))),
  })),
});
