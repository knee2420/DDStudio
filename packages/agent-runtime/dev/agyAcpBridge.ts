import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { Readable, Writable } from 'node:stream';
import {
  client as createAcpClientApp,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type SessionNotification,
} from '@agentclientprotocol/sdk';
import type { Plugin } from 'vite';

export interface AcpConfigOptionView {
  readonly id: string;
  readonly name: string;
  readonly category?: string;
  readonly currentValue: string;
  readonly options: readonly { readonly value: string; readonly name: string; readonly description?: string }[];
}

export interface AcpPermissionView {
  readonly requestId: string;
  readonly sessionKey: string;
  readonly toolCallId: string;
  readonly title: string;
  readonly input: unknown;
  readonly options: readonly { readonly optionId: string; readonly name: string; readonly kind: string }[];
}

export interface AcpStatusView {
  readonly connected: boolean;
  readonly executable: string;
  readonly cwd: string;
  readonly agentInfo: { readonly name: string; readonly version: string } | null;
  readonly tier: { readonly name: string; readonly id: string } | null;
  readonly sessions: Readonly<Record<string, string>>;
  readonly configOptions: readonly AcpConfigOptionView[];
  readonly availableModels: readonly { readonly modelId: string; readonly name: string }[];
  readonly currentModelId: string | null;
  readonly currentModeId: string | null;
  readonly pendingPermissions: readonly AcpPermissionView[];
  readonly lastError: string | null;
}

type SseEvent =
  | { type: 'session'; sessionKey: string; sessionId: string }
  | { type: 'thought'; delta: string }
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: { ok: true; output: unknown } | { ok: false; error: string } }
  | { type: 'permission_request'; request: AcpPermissionView }
  | { type: 'usage'; model: string; input: number; output: number; cached?: number; reasoning?: number }
  | { type: 'done'; stopReason?: string }
  | { type: 'error'; code: string; message: string };

interface ActiveConnection {
  child: ChildProcessWithoutNullStreams;
  conn: ReturnType<ReturnType<typeof createAcpClientApp>['connect']>;
  agentInfo: { name: string; version: string } | null;
  tier: { name: string; id: string } | null;
  sessionsByKey: Map<string, string>;
  keyBySessionId: Map<string, string>;
  configOptions: AcpConfigOptionView[];
  availableModels: { modelId: string; name: string }[];
  currentModelId: string | null;
  currentModeId: string | null;
  stderrLines: string[];
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function writeSse(res: ServerResponse, event: SseEvent): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function parseConfigOptions(raw: unknown): AcpConfigOptionView[] {
  if (!Array.isArray(raw)) return [];
  const out: AcpConfigOptionView[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj['id'] !== 'string' || typeof obj['currentValue'] !== 'string') continue;
    const rawOpts = Array.isArray(obj['options']) ? obj['options'] : [];
    const options: { value: string; name: string; description?: string }[] = [];
    for (const o of rawOpts) {
      if (!o || typeof o !== 'object') continue;
      const opt = o as Record<string, unknown>;
      if (typeof opt['value'] === 'string' && typeof opt['name'] === 'string') {
        options.push({
          value: opt['value'],
          name: opt['name'],
          ...(typeof opt['description'] === 'string' ? { description: opt['description'] } : {}),
        });
      }
    }
    out.push({
      id: obj['id'],
      name: typeof obj['name'] === 'string' ? obj['name'] : obj['id'],
      ...(typeof obj['category'] === 'string' ? { category: obj['category'] } : {}),
      currentValue: obj['currentValue'],
      options,
    });
  }
  return out;
}

/**
 * Vite 개발 서버 전용 Node 측 실제 `agy acp --stdio` 브릿지 플러그인.
 * 브라우저 Playground에서 본인 로그인된 `agy` 계정과 실시간 SSE 스트리밍·권한 승인·모델 전환을 수행한다.
 */
export function agyAcpBridge(options?: { readonly executable?: string; readonly cwd?: string }): Plugin {
  const executable = options?.executable ?? 'agy';
  // packages/agent-runtime 기준 모노레포 루트를 기본 cwd 로 사용
  const defaultCwd = options?.cwd ?? resolve(import.meta.dirname, '..', '..', '..');

  return {
    name: 'dev-api:agy-acp-bridge',
    configureServer(server) {
      let active: ActiveConnection | null = null;
      let connecting: Promise<ActiveConnection> | null = null;
      let lastError: string | null = null;
      let permSeq = 0;

      /** 현재 실행 중인 세션별 SSE 응답 스트림 */
      const activeStreams = new Map<string, ServerResponse>();
      /** 대기 중인 권한 요청 */
      const pendingPerms = new Map<
        string,
        { view: AcpPermissionView; resolve: (optionId: string | null) => void }
      >();

      const teardown = () => {
        for (const [, p] of pendingPerms) p.resolve(null);
        pendingPerms.clear();
        for (const [, streamRes] of activeStreams) {
          if (!streamRes.writableEnded) {
            writeSse(streamRes, { type: 'error', code: 'disconnected', message: 'ACP 연결이 종료되었습니다.' });
            streamRes.end();
          }
        }
        activeStreams.clear();
        if (active) {
          try {
            active.conn.close();
          } catch {
            /* ignore */
          }
          try {
            active.child.kill();
          } catch {
            /* ignore */
          }
          active = null;
        }
      };

      const ensureConnected = async (): Promise<ActiveConnection> => {
        if (active) return active;
        if (connecting) return connecting;

        connecting = (async () => {
          lastError = null;
          const child = spawn(executable, ['acp', '--stdio'], {
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
          });
          const stderrLines: string[] = [];
          child.stderr.on('data', (chunk: Buffer) => {
            const text = chunk.toString('utf8').trim();
            if (text) stderrLines.push(...text.split(/\r?\n/).slice(-5));
            if (stderrLines.length > 30) stderrLines.splice(0, stderrLines.length - 30);
          });

          const stream = ndJsonStream(
            Writable.toWeb(child.stdin) as WritableStream<Uint8Array>,
            Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>,
          );

          const app = createAcpClientApp()
            .onNotification(methods.client.session.update, ({ params }: { params: SessionNotification }) => {
              const sessionKey = active?.keyBySessionId.get(params.sessionId);
              const res = sessionKey ? activeStreams.get(sessionKey) : undefined;
              if (!res) return;
              const update = params.update;
              if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
                writeSse(res, { type: 'text', delta: update.content.text });
              } else if (update.sessionUpdate === 'agent_thought_chunk' && update.content.type === 'text') {
                writeSse(res, { type: 'thought', delta: update.content.text });
              } else if (update.sessionUpdate === 'tool_call') {
                writeSse(res, {
                  type: 'tool_call',
                  callId: update.toolCallId,
                  name: update.title,
                  input: update.rawInput ?? {},
                });
              } else if (update.sessionUpdate === 'tool_call_update') {
                if (update.status === 'completed' || update.status === 'failed') {
                  writeSse(res, {
                    type: 'tool_result',
                    callId: update.toolCallId,
                    name: update.title ?? update.toolCallId,
                    result:
                      update.status === 'completed'
                        ? { ok: true, output: update.rawOutput ?? null }
                        : { ok: false, error: String(update.rawOutput ?? '도구 실행 실패') },
                  });
                }
              }
            })
            .onRequest(methods.client.session.requestPermission, async ({ params }) => {
              const sessionKey = active?.keyBySessionId.get(params.sessionId) ?? 'default';
              const res = activeStreams.get(sessionKey);
              permSeq += 1;
              const requestId = `perm-${permSeq}`;
              const view: AcpPermissionView = {
                requestId,
                sessionKey,
                toolCallId: params.toolCall.toolCallId,
                title: params.toolCall.title ?? params.toolCall.toolCallId,
                input: params.toolCall.rawInput ?? {},
                options: params.options.map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })),
              };

              if (res) {
                writeSse(res, { type: 'permission_request', request: view });
              }

              const chosen = await new Promise<string | null>((resolveChoice) => {
                pendingPerms.set(requestId, { view, resolve: resolveChoice });
              });
              pendingPerms.delete(requestId);

              if (!chosen) return { outcome: { outcome: 'cancelled' } };
              return { outcome: { outcome: 'selected', optionId: chosen } };
            });

          const conn = app.connect(stream);

          child.once('exit', (code) => {
            if (active?.child === child) {
              if (code && code !== 0) {
                lastError = `agy acp 프로세스가 종료되었습니다 (code=${code})${stderrLines.length ? `: ${stderrLines.at(-1)}` : ''}`;
              }
              teardown();
            }
          });
          child.once('error', (err) => {
            lastError = `agy acp 실행 실패: ${err.message}`;
            teardown();
          });

          const init = await conn.agent.request(methods.agent.initialize, {
            protocolVersion: PROTOCOL_VERSION,
            clientInfo: { name: 'ddstudio-playground', version: '0.1.0' },
            clientCapabilities: {},
          });

          const state: ActiveConnection = {
            child,
            conn,
            agentInfo: init.agentInfo
              ? { name: init.agentInfo.name, version: init.agentInfo.version }
              : { name: 'ACP Server', version: 'unknown' },
            tier: null,
            sessionsByKey: new Map(),
            keyBySessionId: new Map(),
            configOptions: [],
            availableModels: [],
            currentModelId: null,
            currentModeId: null,
            stderrLines,
          };
          active = state;
          return state;
        })().catch((err: unknown) => {
          lastError = err instanceof Error ? err.message : String(err);
          teardown();
          throw err;
        }).finally(() => {
          connecting = null;
        });

        return connecting;
      };

      const ensureSession = async (sessionKey: string, cwd = defaultCwd): Promise<{ state: ActiveConnection; sessionId: string }> => {
        const state = await ensureConnected();
        const existing = state.sessionsByKey.get(sessionKey);
        if (existing) return { state, sessionId: existing };

        const created = await state.conn.agent.request(methods.agent.session.new, {
          cwd,
          mcpServers: [],
        });
        state.sessionsByKey.set(sessionKey, created.sessionId);
        state.keyBySessionId.set(created.sessionId, sessionKey);

        const raw = created as unknown as Record<string, unknown>;
        const parsedConfigs = parseConfigOptions(raw['configOptions']);
        if (parsedConfigs.length > 0) state.configOptions = parsedConfigs;

        const rawModels = raw['models'] as { availableModels?: { modelId: string; name: string }[]; currentModelId?: string } | undefined;
        if (rawModels?.availableModels) state.availableModels = rawModels.availableModels;
        if (rawModels?.currentModelId) state.currentModelId = rawModels.currentModelId;

        const rawModes = raw['modes'] as { currentModeId?: string } | undefined;
        if (rawModes?.currentModeId) state.currentModeId = rawModes.currentModeId;

        const rawMeta = raw['_meta'] as { antigravity?: { tier?: { name: string; id: string } } } | undefined;
        if (rawMeta?.antigravity?.tier) state.tier = rawMeta.antigravity.tier;

        return { state, sessionId: created.sessionId };
      };

      const statusSnapshot = (): AcpStatusView => ({
        connected: active !== null,
        executable,
        cwd: defaultCwd,
        agentInfo: active?.agentInfo ?? null,
        tier: active?.tier ?? null,
        sessions: active ? Object.fromEntries(active.sessionsByKey.entries()) : {},
        configOptions: active?.configOptions ?? [],
        availableModels: active?.availableModels ?? [],
        currentModelId: active?.currentModelId ?? null,
        currentModeId: active?.currentModeId ?? null,
        pendingPermissions: [...pendingPerms.values()].map((p) => p.view),
        lastError,
      });

      server.httpServer?.once('close', teardown);

      server.middlewares.use('/api/acp', (req, res) => {
        const path = (req.url ?? '').split('?')[0]!.replace(/^\/+/, '');

        if (req.method === 'GET' && path === 'status') {
          return sendJson(res, 200, statusSnapshot());
        }

        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: 'GET /status 또는 POST 엔드포인트만 지원합니다.' });
        }

        void (async () => {
          const body = await readJsonBody(req);
          const sessionKey = typeof body['sessionKey'] === 'string' && body['sessionKey'].trim() ? body['sessionKey'].trim() : 'default';

          if (path === 'connect') {
            const cwd = typeof body['cwd'] === 'string' && body['cwd'].trim() ? body['cwd'].trim() : defaultCwd;
            await ensureSession(sessionKey, cwd);
            return sendJson(res, 200, statusSnapshot());
          }

          if (path === 'config') {
            const configId = typeof body['configId'] === 'string' ? body['configId'] : '';
            const value = typeof body['value'] === 'string' ? body['value'] : '';
            if (!configId || !value) return sendJson(res, 400, { error: 'configId와 value가 필요합니다.' });
            const { state, sessionId } = await ensureSession(sessionKey);
            const resp = (await state.conn.agent.request(methods.agent.session.setConfigOption, {
              sessionId,
              configId,
              value,
            })) as unknown as Record<string, unknown>;
            const updated = parseConfigOptions(resp['configOptions']);
            if (updated.length > 0) state.configOptions = updated;
            if (configId === 'model') state.currentModelId = value;
            if (configId === 'mode') state.currentModeId = value;
            return sendJson(res, 200, statusSnapshot());
          }

          if (path === 'permission') {
            const requestId = typeof body['requestId'] === 'string' ? body['requestId'] : '';
            const pending = pendingPerms.get(requestId);
            if (!pending) return sendJson(res, 404, { error: '해당 권한 요청을 찾을 수 없습니다.' });
            const optionId = body['cancel'] === true ? null : typeof body['optionId'] === 'string' ? body['optionId'] : null;
            pending.resolve(optionId);
            return sendJson(res, 200, { ok: true, requestId, optionId });
          }

          if (path === 'cancel') {
            const sessionId = active?.sessionsByKey.get(sessionKey);
            if (active && sessionId) {
              await active.conn.agent.notify(methods.agent.session.cancel, { sessionId }).catch(() => undefined);
            }
            return sendJson(res, 200, { ok: true });
          }

          if (path === 'reset') {
            if (body['restartProcess'] === true) {
              teardown();
            } else if (active) {
              const oldId = active.sessionsByKey.get(sessionKey);
              if (oldId) {
                active.sessionsByKey.delete(sessionKey);
                active.keyBySessionId.delete(oldId);
              }
            }
            const { sessionId } = await ensureSession(sessionKey);
            return sendJson(res, 200, { ...statusSnapshot(), sessionId });
          }

          if (path === 'prompt') {
            const prompt = typeof body['prompt'] === 'string' ? body['prompt'].trim() : '';
            if (!prompt) return sendJson(res, 400, { error: 'prompt가 비어 있습니다.' });

            res.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache, no-transform',
              connection: 'keep-alive',
            });

            try {
              const { state, sessionId } = await ensureSession(sessionKey);

              // 선택적 모델/모드 사전 동기화
              if (typeof body['model'] === 'string' && body['model'].trim()) {
                const desiredModel = body['model'].trim();
                const currentCfg = state.configOptions.find((c) => c.id === 'model');
                if (currentCfg && currentCfg.currentValue !== desiredModel && currentCfg.options.some((o) => o.value === desiredModel)) {
                  const cfgResp = (await state.conn.agent.request(methods.agent.session.setConfigOption, {
                    sessionId,
                    configId: 'model',
                    value: desiredModel,
                  })) as unknown as Record<string, unknown>;
                  const updated = parseConfigOptions(cfgResp['configOptions']);
                  if (updated.length > 0) state.configOptions = updated;
                  state.currentModelId = desiredModel;
                }
              }

              if (typeof body['mode'] === 'string' && body['mode'].trim()) {
                const desiredMode = body['mode'].trim();
                const currentMode = state.configOptions.find((c) => c.id === 'mode');
                if (currentMode && currentMode.currentValue !== desiredMode && currentMode.options.some((o) => o.value === desiredMode)) {
                  const cfgResp = (await state.conn.agent.request(methods.agent.session.setConfigOption, {
                    sessionId,
                    configId: 'mode',
                    value: desiredMode,
                  })) as unknown as Record<string, unknown>;
                  const updated = parseConfigOptions(cfgResp['configOptions']);
                  if (updated.length > 0) state.configOptions = updated;
                  state.currentModeId = desiredMode;
                }
              }

              activeStreams.set(sessionKey, res);
              writeSse(res, { type: 'session', sessionKey, sessionId });

              req.once('close', () => {
                if (activeStreams.get(sessionKey) === res) {
                  activeStreams.delete(sessionKey);
                }
              });

              const result = await state.conn.agent.request(methods.agent.session.prompt, {
                sessionId,
                prompt: [{ type: 'text', text: prompt }],
              });

              const meta = (result._meta ?? {}) as Record<string, unknown>;
              const usage = (meta['usage'] ?? (meta['antigravity'] as Record<string, unknown> | undefined)?.['turnUsage'] ?? null) as {
                inputTokens?: number;
                outputTokens?: number;
                cachedReadTokens?: number;
                thoughtTokens?: number;
              } | null;
              if (usage && (usage.inputTokens !== undefined || usage.outputTokens !== undefined)) {
                writeSse(res, {
                  type: 'usage',
                  model: state.currentModelId ?? 'agy-acp',
                  input: usage.inputTokens ?? 0,
                  output: usage.outputTokens ?? 0,
                  cached: usage.cachedReadTokens,
                  reasoning: usage.thoughtTokens,
                });
              }

              writeSse(res, { type: 'done', stopReason: result.stopReason });
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              writeSse(res, { type: 'error', code: 'acp_error', message });
            } finally {
              if (activeStreams.get(sessionKey) === res) activeStreams.delete(sessionKey);
              if (!res.writableEnded) res.end();
            }
            return;
          }

          return sendJson(res, 404, { error: `알 수 없는 ACP 엔드포인트: /api/acp/${path}` });
        })().catch((err: unknown) => {
          if (!res.headersSent) {
            sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
          } else if (!res.writableEnded) {
            res.end();
          }
        });
      });
    },
  };
}
