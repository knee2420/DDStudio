import './agentTrace.css';
import { onUnexpectedError } from '../../../../base/common/event';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ListTraces } from '../../../../platform/agentTrace/common/agentTrace';
import { ContextKey, IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerPanel } from '../../../../workbench/common/views';
import { AGENT_TRACE_PANEL, OpenAgentTrace } from '../common/agentTrace';
import { AgentTraceTab } from './agentTraceTab';

const title = '에이전트 들여다보기';
/** 원문을 남기는 중인지. 아니면 메뉴에도 보이지 않는다 */
const AgentTraceKey = new ContextKey('agentTrace', false);

class AgentTraceAvailability {
  constructor(channel: IContractChannel, contextKeys: IContextKeyService) {
    void channel.call(ListTraces, {}).then(({ traces }) => contextKeys.set(AgentTraceKey, traces !== null), onUnexpectedError);
  }
}
windowContributions.register('agentTrace', AgentTraceAvailability, [IWorkbenchChannel, IContextKeyService]);

registerPanel({ type: AGENT_TRACE_PANEL, title, icon: 'inspect', singleton: true, component: AgentTraceTab });
registerAction(OpenAgentTrace, { title, when: 'workspaceOpen && agentTrace', menus: [{ id: MenuId.AppView, group: '3_agent', order: 2, showWhen: 'agentTrace' }] }, async (accessor) => {
  await accessor.get(ILayoutService).openTab({ type: AGENT_TRACE_PANEL, title });
});
