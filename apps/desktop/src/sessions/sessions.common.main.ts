// 화면에서 도는 에이전트 기능을 모두 불러온다. 불러오면 스스로 등록한다
import './services/tasks/browser/taskViewService';
import './services/asks/browser/askService';
import './services/agentBackends/browser/agentBackendsService';

import './services/contextSources/browser/contextSourcesService';

import './contrib/chat/browser/chat.contribution';
import './contrib/contextSources/browser/tabs.contribution';
import './contrib/contextSources/browser/resources.contribution';
import './contrib/contextSources/browser/web.contribution';
import './contrib/contextSources/browser/contextDecorations.contribution';
import './contrib/agentSettings/browser/agentSettings.contribution';
import './contrib/agentTrace/browser/agentTrace.contribution';
import './contrib/asks/browser/asks.contribution';
import './contrib/plan/browser/plan.contribution';
import './contrib/activity/browser/activity.contribution';
import './contrib/evaluation/browser/evaluation.contribution';
import './contrib/analysis/browser/analysis.contribution';
