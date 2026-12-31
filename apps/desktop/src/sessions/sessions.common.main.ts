// 화면에서 도는 에이전트 기능을 모두 불러온다. 불러오면 스스로 등록한다
import './services/tasks/browser/taskViewService';
import './services/asks/browser/askService';
import './services/jobOutcomes/browser/jobOutcomesService';
import './services/agentBackends/browser/agentBackendsService';

import './services/contextSources/browser/contextSourcesService';
import './services/materials/browser/materialService';

import './contrib/chat/browser/chat.contribution';
import './contrib/inlineWriting/browser/inlineWriting.contribution';
import './contrib/comments/browser/comments.contribution';
import './contrib/sectionNotes/browser/sectionNotes.contribution';
import './contrib/sendTo/browser/sendTo.contribution';
import './contrib/replyRating/browser/replyRating.contribution';
import './contrib/jobOutcomes/browser/jobOutcomes.contribution';
import './contrib/screenMarks/browser/screenMarkFooter';
import './contrib/reader/browser/reader.contribution';
import './contrib/proofing/browser/proofing.contribution';
import './contrib/contextSources/browser/library.contribution';
import './contrib/contextSources/browser/tabs.contribution';
import './contrib/contextSources/browser/resources.contribution';
import './contrib/contextSources/browser/web.contribution';
import './contrib/contextSources/browser/webRegion.contribution';
import './contrib/contextSources/browser/contextDecorations.contribution';
import './contrib/agentSettings/browser/agentSettings.contribution';
import './contrib/agentTrace/browser/agentTrace.contribution';
import './contrib/asks/browser/asks.contribution';
import './contrib/plan/browser/plan.contribution';
import './contrib/activity/browser/activity.contribution';
import './contrib/webWatch/browser/webWatch.contribution';
import './contrib/backgroundTasks/browser/backgroundTasks.contribution';
import './contrib/evaluation/browser/evaluation.contribution';
import './contrib/templateWriting/browser/templateWriting.contribution';
import './contrib/analysis/browser/analysis.contribution';
