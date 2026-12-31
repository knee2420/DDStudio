import { launchAcpProcess, serveTools, splitCommand } from 'agent-runtime/node';
import {
  createAcpProvider, inspectAcpAccount, inspectAcpAgent, isAuthRequired, signInAcpAccount, signOutAcpAccount,
  type AcpAccountReport, type AcpPermissionRequest, type AcpStep,
} from 'agent-runtime/providers/acp';
import { spawn } from 'node:child_process';
import type { BackendAccountState, BackendLaunch, BackendReport } from '../../../../../platform/agentBackends/common/agentBackends';
import { registerAgentProvider } from '../../../../../platform/agentHost/common/agentProvider';
import { product } from '../../../../../platform/product/common/product';
import { isAppTool, TOOL_SERVER } from '../../runtime/common/appToolName';
import { createRuntimeAgentProvider, type OpenContext } from '../../runtime/node/runtimeProvider';
import { toBackendMeters } from '../common/quotaMeters';

const connection = ({ fields, workFolder }: BackendLaunch) => ({ clientName: product.applicationName, cwd: workFolder, connect: () => launchAcpProcess(fields['command']!, workFolder) });

function toBackendAccount(report: AcpAccountReport): BackendAccountState {
  const active = report.accounts.find((each) => each.isActive) ?? report.accounts[0] ?? null;
  return {
    state: report.state,
    accountLabel: active?.label ?? active?.name ?? null,
    accountEmail: active?.email ?? null,
    methods: report.methods.map(({ id, name, description, kind }) => ({ id, name, description, kind })),
    canSignOut: report.canSignOut,
  };
}

function runTerminalLogin(commandLine: string, extra: { args: readonly string[]; env: Readonly<Record<string, string>> }, cwd: string, signal: AbortSignal): Promise<number | null> {
  const [program] = splitCommand(commandLine);
  if (!program) return Promise.resolve(null);
  return new Promise((resolve) => {
    const child = spawn(program, [...extra.args], {
      cwd,
      env: { ...process.env, ...extra.env },
      shell: process.platform === 'win32',
      windowsHide: false,
      stdio: 'ignore',
    });
    const onAbort = () => child.kill();
    signal.addEventListener('abort', onAbort, { once: true });
    child.once('error', () => {
      signal.removeEventListener('abort', onAbort);
      resolve(null);
    });
    child.once('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      resolve(code);
    });
  });
}

async function inspectConnected(launch: BackendLaunch, signal: AbortSignal): Promise<BackendReport> {
  const { name, version, models, efforts, effort, quota } = await inspectAcpAgent(connection(launch), signal);
  return {
    name: [name ?? '이름을 알려 주지 않는 에이전트', version].filter(Boolean).join(' '),
    models,
    efforts,
    effort,
    meters: quota && toBackendMeters(quota),
  };
}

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
      try {
        const connected = await inspectConnected(launch, signal);
        const account = await inspectAcpAccount(connection(launch), signal).then(toBackendAccount, () => null);
        return { ...connected, ...(account && { account }) };
      } catch (error) {
        if (!isAuthRequired(error)) throw error;
        const account = toBackendAccount(await inspectAcpAccount(connection(launch), signal));
        return { name: null, models: [], meters: null, account };
      }
    },
    async signIn(launch, methodId, signal) {
      const account = await signInAcpAccount(
        {
          ...connection(launch),
          runInTerminal: (extra, sig) => runTerminalLogin(launch.fields['command']!, extra, launch.workFolder, sig),
        },
        methodId,
        signal,
      );
      if (account.state === 'ready') {
        const connected = await inspectConnected(launch, signal);
        return { ...connected, account: toBackendAccount(account) };
      }
      return { name: null, models: [], meters: null, account: toBackendAccount(account) };
    },
    async signOut(launch, signal) {
      const account = await signOutAcpAccount(connection(launch), signal);
      return { name: null, models: [], meters: null, account: toBackendAccount(account) };
    },
  }),
);
