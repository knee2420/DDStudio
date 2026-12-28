// 본체에서 도는 기능을 모두 불러온다. 불러오면 스스로 등록한다
import '../workbench/workbench.host.main';
import './services/conversations/node/conversationStore';
import './services/tasks/node/taskViewHost';

import './contrib/providers/googleAdk/node/googleAdk.host.contribution';
import './contrib/providers/openaiApi/node/openaiApi.host.contribution';
import './contrib/providers/acp/node/acp.host.contribution';
import './contrib/activity/node/activity.host.contribution';
import './contrib/asks/node/asks.host.contribution';
import './contrib/plan/node/plan.host.contribution';
import './contrib/subagents/node/subagents.host.contribution';
import './contrib/evaluation/node/evaluation.host.contribution';
import './contrib/analysis/node/analysis.host.contribution';
import './contrib/reference/node/reference.host.contribution';
