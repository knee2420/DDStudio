import { registerAgentBackend } from '../../../../../platform/agentBackends/common/backendRegistry';
import { toBackendMeters } from '../common/quotaMeters';

registerAgentBackend({
  id: 'acp',
  title: '내 구독 (ACP)',
  kind: 'acp',
  detail: '이 컴퓨터에 깔고 로그인해 둔 에이전트에게 맡깁니다. Antigravity처럼 ACP로 말하는 것이면 됩니다',
  order: 3,
  provider: 'acp',
  fields: [{ id: 'command', label: '실행할 명령', placeholder: 'agy acp --stdio', required: true, initial: 'agy acp --stdio' }],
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
