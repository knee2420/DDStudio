import { DEFAULT_MODEL_CATALOG } from 'agent-runtime';
import { registerAgentBackend } from '../../../../../platform/agentBackends/common/backendRegistry';

registerAgentBackend({
  id: 'googleAdk',
  title: 'Google Gemini',
  kind: 'api',
  detail: '내 API 키로 Gemini를 바로 부릅니다',
  order: 1,
  provider: 'googleAdk',
  fields: [],
  secret: { label: 'API 키', required: true },
  needsModel: true,
  models: DEFAULT_MODEL_CATALOG.filter((model) => model.providerId === 'google-adk').map(({ id, label, inputPricePerMillion, outputPricePerMillion }) => ({ id, label, price: { input: inputPricePerMillion, output: outputPricePerMillion } })),
});
