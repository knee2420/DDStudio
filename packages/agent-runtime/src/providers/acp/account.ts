import { client as createAcpClientApp, methods, type AuthMethod } from '@agentclientprotocol/sdk';
import { isAuthRequired, open, type AcpConnectionOptions } from './connection';

/**
 * 바깥 에이전트가 쓰는 AI 계정. 로그인은 에이전트가 스스로 하고 우리는 부탁만 한다.
 * 토큰은 오지도 않고 묻지도 않는다. 이름과 메일은 보여 주기만 하고 기록에 남기지 않는다.
 */
export interface AcpAccount {
  label: string;
  description: string | null;
  isActive: boolean;
  name: string | null;
  email: string | null;
  organization: string | null;
}

/** agent: 부탁하면 에이전트가 브라우저를 연다. terminal: 에이전트를 터미널에서 따로 띄운다 */
export type AcpSignInMethod = { id: string; name: string; description: string | null } & ({ kind: 'agent' } | { kind: 'terminal'; args: readonly string[]; env: Readonly<Record<string, string>> });

export interface AcpAccountReport {
  /** ready: 바로 일을 맡길 수 있다. unknown: 에이전트가 모른다고 한다 */
  state: 'ready' | 'needs_login' | 'unknown';
  accounts: AcpAccount[];
  /** 비어 있으면 앱에서 로그인할 수 없다. 그 프로그램에서 직접 하라고 안내한다 */
  methods: AcpSignInMethod[];
  canSignOut: boolean;
}

export interface AcpAccountOptions extends AcpConnectionOptions {
  /** 에이전트를 켜는 명령에 args와 env를 더해 사람이 볼 수 있는 터미널에서 돌리고 종료 코드를 준다. 없으면 그런 방법은 오지 않는다 */
  runInTerminal?: (extra: { args: readonly string[]; env: Readonly<Record<string, string>> }, signal: AbortSignal) => Promise<number | null>;
}

const toMethod = (method: AuthMethod): AcpSignInMethod => {
  const shared = { id: method.id, name: method.name, description: method.description ?? null };
  return 'type' in method && method.type === 'terminal' ? { ...shared, kind: 'terminal', args: method.args ?? [], env: method.env ?? {} } : { ...shared, kind: 'agent' };
};

const connect = (options: AcpAccountOptions, signal?: AbortSignal) => open(createAcpClientApp(), options, { signal, capabilities: options.runInTerminal ? { auth: { terminal: true } } : {} });
type Connected = Awaited<ReturnType<typeof connect>>;

async function readState({ agent, greeting }: Connected, cwd: string): Promise<Pick<AcpAccountReport, 'state' | 'accounts'>> {
  if (greeting.agentCapabilities?.auth?.status) {
    const { state, accounts } = await agent.request(methods.agent.auth.status, {});
    return {
      state: state === 'authenticated' || state === 'not_required' ? 'ready' : state === 'unauthenticated' ? 'needs_login' : 'unknown',
      accounts: (accounts ?? []).map((each) => ({ label: each.label, description: each.description ?? null, isActive: each.active ?? false, name: each.name ?? null, email: each.email ?? null, organization: each.organization ?? null })),
    };
  }
  // 상태를 알려 주지 않는 에이전트는 대화를 하나 열어 보면 안다. 일은 맡기지 않는다
  try {
    await agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
    return { state: 'ready', accounts: [] };
  } catch (error) {
    if (isAuthRequired(error)) return { state: 'needs_login', accounts: [] };
    throw error;
  }
}

async function report(connected: Connected, options: AcpAccountOptions): Promise<AcpAccountReport> {
  const { greeting } = connected;
  return {
    ...(await readState(connected, options.cwd ?? '/')),
    methods: (greeting.authMethods ?? []).map(toMethod),
    canSignOut: Boolean(greeting.agentCapabilities?.auth?.logout),
  };
}

/** 어느 계정으로 이어져 있는지, 어떻게 로그인할 수 있는지 본다 */
export async function inspectAcpAccount(options: AcpAccountOptions, signal?: AbortSignal): Promise<AcpAccountReport> {
  const connected = await connect(options, signal);
  try {
    return await report(connected, options);
  } finally {
    connected.close();
  }
}

/** 고른 방법으로 로그인을 부탁하고, 끝난 뒤의 상태를 준다. signal로 그만둘 수 있다 */
export async function signInAcpAccount(options: AcpAccountOptions, methodId: string, signal: AbortSignal): Promise<AcpAccountReport> {
  const connected = await connect(options, signal);
  try {
    const method = connected.greeting.authMethods?.map(toMethod).find(({ id }) => id === methodId);
    if (!method) throw new Error(`이 에이전트에 없는 로그인 방법입니다: ${methodId}`);
    if (method.kind === 'agent') {
      await connected.agent.request(methods.agent.authenticate, { methodId });
      return await report(connected, options);
    }
    // 터미널에서 로그인한 것은 새로 켠 에이전트라야 안다
    connected.close();
    if (!options.runInTerminal) throw new Error('이 로그인 방법에는 터미널이 필요합니다');
    const exitCode = await options.runInTerminal({ args: method.args, env: method.env }, signal);
    signal.throwIfAborted();
    if (exitCode !== 0) throw new Error(`로그인을 마치지 못했습니다 (종료 코드 ${String(exitCode)})`);
  } catch (error) {
    // 연결을 끊어서 난 실패가 아니라 그만둔 것으로 알린다
    signal.throwIfAborted();
    throw error;
  } finally {
    connected.close();
  }
  return inspectAcpAccount(options, signal);
}

/** 에이전트의 계정을 끊는다. 이 컴퓨터의 다른 곳에서 쓰던 로그인도 함께 끊길 수 있다 */
export async function signOutAcpAccount(options: AcpAccountOptions, signal?: AbortSignal): Promise<AcpAccountReport> {
  const connected = await connect(options, signal);
  try {
    if (!connected.greeting.agentCapabilities?.auth?.logout) throw new Error('이 에이전트는 앱에서 로그아웃할 수 없습니다');
    await connected.agent.request(methods.agent.logout, {});
    return await report(connected, options);
  } finally {
    connected.close();
  }
}
