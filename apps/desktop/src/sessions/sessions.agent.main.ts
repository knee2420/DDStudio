// agent 본체의 맨 처음. 에이전트를 돌리는 쪽을 여기에 하나씩 더한다
import './contrib/providers/scripted/node/scripted.agent.contribution';
import './contrib/providers/googleAdk/node/googleAdk.agent.contribution';
import './contrib/providers/openaiApi/node/openaiApi.agent.contribution';
import './contrib/providers/acp/node/acp.agent.contribution';
import { startAgentHost } from '../platform/agentHost/node/agentHostWorker';

startAgentHost();
