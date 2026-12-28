import { registerAgentBackend } from '../../../../../platform/agentBackends/common/backendRegistry';

const address = { id: 'baseUrl', label: '주소', required: true };

registerAgentBackend({
  id: 'openaiApi',
  title: '다른 모델 서버',
  kind: 'api',
  detail: 'OpenAI와 같은 방식으로 답하는 서버. 내 컴퓨터에서 도는 Ollama도 됩니다',
  order: 2,
  provider: 'openaiApi',
  fields: [{ ...address, placeholder: 'http://localhost:11434/v1' }],
  secret: { label: 'API 키', required: false },
  needsModel: true,
  models: [],
});
// 회사 서버도 같은 방식으로 말한다. 로그인으로 바뀌면 여기의 provider만 바꾼다
registerAgentBackend({
  id: 'companyServer',
  title: '회사 서버',
  kind: 'server',
  detail: '회사에서 정해 준 주소와 키로 씁니다',
  order: 4,
  provider: 'openaiApi',
  fields: [{ ...address, placeholder: 'https://회사 주소/v1' }],
  secret: { label: '회사에서 받은 키', required: true },
  needsModel: true,
  models: [],
});
