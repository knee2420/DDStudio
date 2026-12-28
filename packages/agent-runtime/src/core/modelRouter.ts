import type { BackendMode, BackendSelection, ModelRole, ModelSpec } from '../contract/backend';

/** 주력 모델 카탈로그 (Gemini 4 계열 · Gemma 4 · ACP · 회사 Managed API) */
export const DEFAULT_MODEL_CATALOG: readonly ModelSpec[] = [
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (High 추론 · 플래그십)',
    providerId: 'google-adk',
    backend: 'byok',
    contextWindow: 1_000_000,
    inputPricePerMillion: 4.0,
    outputPricePerMillion: 20.0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['orchestrator', 'verifier'],
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (고성능 코딩 · 분석)',
    providerId: 'google-adk',
    backend: 'byok',
    contextWindow: 1_000_000,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['orchestrator', 'specialist'],
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (고속 병렬 서브에이전트)',
    providerId: 'google-adk',
    backend: 'byok',
    contextWindow: 1_000_000,
    inputPricePerMillion: 1.5,
    outputPricePerMillion: 7.5,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['specialist', 'lightweight'],
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (초고속 · 경량)',
    providerId: 'google-adk',
    backend: 'byok',
    contextWindow: 1_000_000,
    inputPricePerMillion: 1.5,
    outputPricePerMillion: 7.5,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['lightweight', 'specialist', 'verifier'],
  },
  {
    id: 'gemma-4-31b-it',
    label: 'Gemma 4 31B IT (오픈웨이트)',
    providerId: 'direct-api',
    backend: 'byok',
    contextWindow: 256_000,
    inputPricePerMillion: 0.0,
    outputPricePerMillion: 0.0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['specialist', 'lightweight'],
  },
  {
    id: 'acp/antigravity-default',
    label: 'Antigravity (ACP 본인 계정)',
    providerId: 'acp',
    backend: 'acp',
    contextWindow: 1_000_000,
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['orchestrator', 'specialist', 'verifier'],
  },
  {
    id: 'acp/external-cli',
    label: 'External CLI Agent (ACP)',
    providerId: 'acp',
    backend: 'acp',
    contextWindow: 200_000,
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['specialist'],
  },
  {
    id: 'managed/gemini-4-carbon',
    label: 'Managed Gemini 4 Carbon (회사 API · High 추론)',
    providerId: 'managed',
    backend: 'managed',
    contextWindow: 1_000_000,
    inputPricePerMillion: 4.5,
    outputPricePerMillion: 22.0,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['orchestrator', 'verifier'],
  },
  {
    id: 'managed/gemini-4-neon',
    label: 'Managed Gemini 4 Neon (회사 API · 균형)',
    providerId: 'managed',
    backend: 'managed',
    contextWindow: 1_000_000,
    inputPricePerMillion: 3.3,
    outputPricePerMillion: 16.5,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['orchestrator', 'specialist'],
  },
  {
    id: 'managed/gemini-4-hydrogen',
    label: 'Managed Gemini 4 Hydrogen (회사 API · 경량)',
    providerId: 'managed',
    backend: 'managed',
    contextWindow: 1_000_000,
    inputPricePerMillion: 1.65,
    outputPricePerMillion: 8.25,
    capabilities: { tools: true, vision: true, reasoning: true, streaming: true },
    recommendedRoles: ['lightweight', 'specialist'],
  },
];

export interface ModelRouterOptions {
  catalog?: readonly ModelSpec[];
  initialSelection?: BackendSelection;
}

export interface RouteResult {
  providerId: string;
  modelId: string;
  backend: BackendMode;
  spec?: ModelSpec;
  usedFallback: boolean;
  fallbackIndex: number;
}

export function createModelRouter(options: ModelRouterOptions = {}) {
  const catalog = new Map<string, ModelSpec>();
  for (const spec of options.catalog ?? DEFAULT_MODEL_CATALOG) catalog.set(spec.id, spec);

  let selection: BackendSelection = options.initialSelection ?? {
    mode: 'byok',
    providerId: 'google-adk',
    modelId: 'gemini-4-neon',
    fallbackChain: [
      { providerId: 'google-adk', modelId: 'gemini-4-hydrogen' },
      { providerId: 'direct-api', modelId: 'gemma-4-31b-it' },
    ],
  };

  const roleOverrides = new Map<ModelRole, { providerId: string; modelId: string }>();

  return {
    registerModel(spec: ModelSpec): void {
      catalog.set(spec.id, spec);
    },
    listModels(filter?: { backend?: BackendMode; role?: ModelRole }): ModelSpec[] {
      return [...catalog.values()].filter((spec) => {
        if (filter?.backend && spec.backend !== filter.backend) return false;
        if (filter?.role && !spec.recommendedRoles.includes(filter.role)) return false;
        return true;
      });
    },
    getModel(id: string): ModelSpec | undefined {
      return catalog.get(id);
    },
    getSelection(): BackendSelection {
      return { ...selection, fallbackChain: selection.fallbackChain ? [...selection.fallbackChain] : undefined };
    },
    /** 실행 도중에도 즉시 백엔드/모델 전환(Hot-switch) */
    setSelection(next: BackendSelection): void {
      selection = { ...next };
    },
    setRoleOverride(role: ModelRole, target: { providerId: string; modelId: string } | null): void {
      if (target) roleOverrides.set(role, target);
      else roleOverrides.delete(role);
    },
    resolve(params: { role?: ModelRole; preferredModel?: string; attempt?: number } = {}): RouteResult {
      const attempt = params.attempt ?? 0;
      if (attempt > 0 && selection.fallbackChain && selection.fallbackChain[attempt - 1]) {
        const fb = selection.fallbackChain[attempt - 1]!;
        const spec = catalog.get(fb.modelId);
        return { providerId: fb.providerId, modelId: fb.modelId, backend: spec?.backend ?? selection.mode, spec, usedFallback: true, fallbackIndex: attempt };
      }
      if (params.preferredModel) {
        const spec = catalog.get(params.preferredModel);
        if (spec && spec.backend === selection.mode) {
          return { providerId: spec.providerId, modelId: spec.id, backend: spec.backend, spec, usedFallback: false, fallbackIndex: 0 };
        }
      }
      if (params.role && roleOverrides.has(params.role)) {
        const override = roleOverrides.get(params.role)!;
        const spec = catalog.get(override.modelId);
        return { providerId: override.providerId, modelId: override.modelId, backend: spec?.backend ?? selection.mode, spec, usedFallback: false, fallbackIndex: 0 };
      }
      const spec = catalog.get(selection.modelId);
      return { providerId: selection.providerId, modelId: selection.modelId, backend: selection.mode, spec, usedFallback: false, fallbackIndex: 0 };
    },
  };
}
export type ModelRouter = ReturnType<typeof createModelRouter>;
