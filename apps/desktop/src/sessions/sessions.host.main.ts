// 본체에서 도는 기능을 모두 불러온다. 불러오면 스스로 등록한다
import '../workbench/workbench.host.main';
import './services/conversations/node/conversationStore';
import './services/tasks/node/taskViewHost';
import './services/jobOutcomes/node/jobOutcomesHost';

import './contrib/providers/googleAdk/node/googleAdk.host.contribution';
import './contrib/providers/openaiApi/node/openaiApi.host.contribution';
import './contrib/providers/acp/node/acp.host.contribution';
import './contrib/activity/node/agent/activityTools';
import './contrib/comments/node/comments.host.contribution';
import './contrib/sectionNotes/node/sectionNotes.host.contribution';
import './contrib/reader/node/reader.host.contribution';
import './contrib/proofing/node/proofing.host.contribution';
import './contrib/replyRating/node/replyRating.host.contribution';
import './contrib/asks/node/agent/askTools';
import './contrib/plan/node/agent/planTools';
import './contrib/subagents/node/agent/subagentTools';
import './contrib/evaluation/node/evaluation.host.contribution';
import './contrib/evaluation/node/agent/evaluationTools';
import './contrib/analysis/node/analysis.host.contribution';
import './contrib/reference/node/agent/referenceTools';
