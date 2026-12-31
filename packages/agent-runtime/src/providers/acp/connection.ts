import { client as createAcpClientApp, methods, PROTOCOL_VERSION, type AgentApp, type AnyMessage, type ClientCapabilities, type Stream } from '@agentclientprotocol/sdk';
import type { OnExchange } from '../../contract/trace';

export type AcpTarget = Stream | AgentApp | { stream: Stream | AgentApp; close(): void };

/** launch 프로그램을 켜고 잇기 · greet 인사 · session 대화 열기 */
export type AcpStep = 'launch' | 'greet' | 'session';

export interface AcpConnectionOptions {
  /** 외부 ACP 에이전트 Stream(ndJsonStream/WS/HTTP) 또는 인프로세스 AgentApp 생성기. close를 함께 주면 다 쓴 뒤에 부른다 */
  connect: () => AcpTarget | Promise<AcpTarget>;
  /** 작업 디렉토리 (session/new에 전달) */
  cwd?: string;
  /** 클라이언트 이름. 앱의 이름을 준다. 안 주면 패키지 이름 */
  clientName?: string;
  /** 클라이언트 버전 */
  clientVersion?: string;
  /** 첫 부탁을 보내기까지의 단계마다 걸린 시간(ms) */
  onStep?: (step: AcpStep, ms: number) => void;
}

export type ClientApp = ReturnType<typeof createAcpClientApp>;

/** 오가는 메시지를 지나가는 대로 보여 준다. 도구 서버의 암호는 가린다 */
function watch(stream: Stream, onExchange: OnExchange): Stream {
  const tap = (direction: 'sent' | 'received') =>
    new TransformStream<AnyMessage, AnyMessage>({
      transform(message, controller) {
        const { method, params } = message as { method?: string; params?: { mcpServers?: object[] } };
        const shown = params?.mcpServers ? { ...message, params: { ...params, mcpServers: params.mcpServers.map((server) => ({ ...server, headers: '(가림)' })) } } : message;
        onExchange({ direction, channel: 'acp', name: method ?? '답', body: shown });
        controller.enqueue(message);
      },
    });
  const out = tap('sent');
  // 저쪽이 먼저 끊긴 것은 잇는 쪽이 알아챈다
  void out.readable.pipeTo(stream.writable).catch(() => undefined);
  return { writable: out.writable, readable: stream.readable.pipeThrough(tap('received')) };
}

/** 실패한 단계도 걸린 만큼 알린다 */
export const timerOf = ({ onStep }: Pick<AcpConnectionOptions, 'onStep'>) => async <T>(step: AcpStep, work: () => Promise<T>): Promise<T> => {
  const from = performance.now();
  try {
    return await work();
  } finally {
    onStep?.(step, performance.now() - from);
  }
};

/** 잇고 인사까지 한다. 다 쓰면 close */
export async function open(app: ClientApp, options: AcpConnectionOptions, { signal, onExchange, capabilities = {} }: { signal?: AbortSignal; onExchange?: OnExchange; capabilities?: ClientCapabilities } = {}) {
  const timed = timerOf(options);
  const connected = await timed('launch', async () => options.connect());
  const { stream: target, close: closeTarget } = 'stream' in connected ? connected : { stream: connected, close: undefined };
  const connection = 'writable' in target ? app.connect(onExchange ? watch(target, onExchange) : target) : app.connect(target);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    signal?.removeEventListener('abort', close);
    connection.close();
    closeTarget?.();
  };
  signal?.addEventListener('abort', close, { once: true });
  if (signal?.aborted) close();
  try {
    const greeting = await timed('greet', () => connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientInfo: { name: options.clientName ?? 'agent-runtime', version: options.clientVersion ?? '0.1.0' },
      clientCapabilities: capabilities,
    }));
    return { agent: connection.agent, greeting, close };
  } catch (error) {
    close();
    throw error;
  }
}

/** 규약이 정한 번호. AI 계정에 로그인하지 않아 일을 시작할 수 없다 */
const AUTH_REQUIRED = -32000;
export const isAuthRequired = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === AUTH_REQUIRED;
