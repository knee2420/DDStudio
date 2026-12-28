import './agentSettings.css';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { registerHelpTopic } from '../../../../workbench/common/helpTopics';
import { OpenSettings, registerSettingPage } from '../../../../workbench/common/settingPages';
import { OpenAgentSettings } from '../common/agentSettings';
import { AgentSettingsTab } from './agentSettingsTab';

const PAGE = 'agent';
registerSettingPage({ id: PAGE, title: '에이전트', order: 10, component: AgentSettingsTab });
registerAction(OpenAgentSettings, { title: '에이전트 설정', icon: 'settings', when: 'workspaceOpen', menus: [{ id: MenuId.AppView, group: '3_agent', order: 1 }] }, (accessor) => accessor.get(ICommandService).run(OpenSettings, { page: PAGE }));
registerHelpTopic({
  id: 'agent', title: '에이전트에게 맡기기', order: 4,
  lines: ['오른쪽 「AI 채팅」에 시킬 일을 적습니다. 파일 목록의 문서를 끌어다 놓으면 볼 것으로 붙습니다.', '에이전트가 고친 글은 문서 위에 그대로 보이고, 승인해야 파일에 들어갑니다.', '무엇으로 돌릴지는 설정의 「에이전트」에서 고릅니다.'],
});
