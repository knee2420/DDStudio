import { discoverAcpCandidates } from 'agent-runtime/node';
import { registerAgentBackend } from '../../../../../platform/agentBackends/common/backendRegistry';
import { toBackendMeters } from '../common/quotaMeters';

registerAgentBackend({
  id: 'acp',
  title: '내 구독 (ACP)',
  kind: 'acp',
  detail: '이 컴퓨터에 깔아 둔 ACP 에이전트(Claude Code, Antigravity, Codex, Gemini CLI 등)를 골라 계정으로 연결합니다',
  order: 3,
  provider: 'acp',
  presets: discoverAcpCandidates,
  fields: [{ id: 'command', label: '실행할 명령', placeholder: '위 후보에서 고르거나 명령을 직접 입력하세요', required: true, initial: '' }],
  secret: null,
  needsModel: false,
  models: [],
  async readQuota({ fields, workFolder, signal }) {
    // 물을 때만 불러온다. 앱이 켜지는 길에 두지 않는다
    const { readUsageByCommand } = await import('agent-runtime/node');
    const pools = await readUsageByCommand(fields['command'] ?? '', workFolder, signal);
    return pools && toBackendMeters(pools);
  },
});
