import { launchAcpProcess, serveTools } from 'agent-runtime/node';
import { createAcpProvider, inspectAcpAgent, type AcpPermissionRequest, type AcpStep } from 'agent-runtime/providers/acp';
import type { BackendLaunch } from '../../../../../platform/agentBackends/common/agentBackends';
import { registerAgentProvider } from '../../../../../platform/agentHost/common/agentProvider';
import { product } from '../../../../../platform/product/common/product';
import { isAppTool, TOOL_SERVER } from '../../runtime/common/appToolName';
import { createRuntimeAgentProvider, type OpenContext } from '../../runtime/node/runtimeProvider';
import { toBackendMeters } from '../common/quotaMeters';

const connection = ({ fields, workFolder }: BackendLaunch) => ({ clientName: product.applicationName, cwd: workFolder, connect: () => launchAcpProcess(fields['command']!, workFolder) });

/** 우리 도구는 앱의 문에서 허락을 받으므로 여기서 또 묻지 않는다. 그 에이전트가 가진 도구는 사람에게 묻는다 */
async function decide({ title = '이름 없는 도구', input, options }: AcpPermissionRequest, toolNames: readonly string[], { task, whileHuman }: OpenContext): Promise<string | null> {
  const allow = options.find(({ kind }) => kind === 'allow_once')?.optionId ?? null;
  if (isAppTool(title, toolNames, input)) return allow ?? options.find(({ kind }) => kind === 'allow_always')?.optionId ?? null;
  if (allow === null || task === null) return null;
  const { choiceIds, skipped } = await whileHuman(() =>
    task.requestApproval({
      kind: 'permission', text: `에이전트가 가진 도구를 써도 될까요? ${title}`, why: input === undefined ? '앱을 거치지 않는 일입니다' : `앱을 거치지 않는 일입니다: ${JSON.stringify(input).slice(0, 500)}`, allowText: false,
      choices: [{ id: 'once', label: '이번만', detail: '', recommended: false }, { id: 'deny', label: '안 됨', detail: '', recommended: true }],
    }),
  );
  return !skipped && choiceIds.includes('once') ? allow : null;
}

registerAgentProvider(
  createRuntimeAgentProvider({
    id: 'acp',
    open(context) {
      const { launch, report } = context;
      let toolNames: string[] = [];
      const steps: Partial<Record<AcpStep, number>> = {};
      return createAcpProvider({
        ...connection(launch),
        onStep(step, ms) {
          steps[step] = Math.round(ms);
          if (step === 'session') context.task?.connected(steps);
        },
        serveTools: (tools, onExchange) => {
          toolNames = [...new Set([...toolNames, ...tools.map((tool) => tool.name)])];
          return serveTools(TOOL_SERVER, tools, onExchange);
        },
        onPermission: (request) => decide(request, toolNames, context),
        onQuota: (pools) => report({ meters: toBackendMeters(pools) }),
        onContextSize: (size) => report({ context: size }),
      });
    },
    async inspect(launch, signal) {
      const { name, version, models, quota } = await inspectAcpAgent(connection(launch), signal);
      return { name: [name ?? '이름을 알려 주지 않는 에이전트', version].filter(Boolean).join(' '), models, meters: quota && toBackendMeters(quota) };
    },
  }),
);
