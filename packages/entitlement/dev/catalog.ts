import { defineCatalog, type Plan } from '../src/index';

const FEATURES = [
  'ai', 'ai.edit', 'ai.web', 'ai.source', 'ai.source.analyze', 'ai.marking', 'ai.evidence', 'ai.evaluate', 'ai.reference', 'ai.subagent', 'ai.parallel',
  'model', 'model.acp', 'model.api', 'model.hosted', 'model.hosted.high',
  'marking', 'deck', 'comment', 'graph', 'template', 'doc.outline', 'doc.pdf', 'doc.ocr',
];
const PAID = { ai: true, 'model.acp': true, marking: true, deck: true, comment: true, graph: true };
/** 모두에게 여는 것 */
const OPEN = { 'doc.outline': true, 'doc.pdf': true, 'doc.ocr': true, template: true };

/** 시험용 요금표. 이름과 숫자는 임시이고 진짜는 앱이 갖는다 */
export const CATALOG = defineCatalog({
  features: FEATURES,
  limits: ['vault.count'],
  plans: [
    { id: 'free', features: OPEN, limits: { 'vault.count': 1 } },
    { id: 'basic', features: { ...OPEN, ...PAID }, limits: { 'vault.count': 5 } },
    { id: 'pro', features: { ...OPEN, ...PAID }, limits: { 'vault.count': 10 } },
    { id: 'premium', features: { ...OPEN, ...PAID, model: true }, limits: { 'vault.count': null } },
  ],
});
export const withPlan = (id: string, change: (plan: Plan) => Plan) => defineCatalog({ ...CATALOG, plans: CATALOG.plans.map((plan) => (plan.id === id ? change(plan) : plan)) });

export const PLAN_LABEL: Record<string, string> = { free: '무료', basic: '베이직', pro: '프로', premium: '프리미엄' };
export const FEATURE_LABEL: Record<string, string> = {
  ai: 'AI에게 맡기기', 'ai.edit': '문서 고치기', 'ai.web': '웹 찾아보기', 'ai.parallel': '병렬 처리',
  'model.acp': '내 AI 계정 (ACP)', 'model.api': 'API 키', 'model.hosted': '우리 모델',
  marking: '마킹 표시', deck: '지식 덱', comment: '코멘트', graph: 'note-graph', 'doc.pdf': 'PDF 보기',
};
