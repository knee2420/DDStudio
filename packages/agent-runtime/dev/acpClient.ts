import type { AcpPermissionView, AcpStatusView } from './agyAcpBridge';

export type { AcpConfigOptionView, AcpPermissionView, AcpStatusView } from './agyAcpBridge';

export type AcpStreamEvent =
  | { type: 'session'; sessionKey: string; sessionId: string }
  | { type: 'thought'; delta: string }
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; callId: string; name: string; input: unknown }
  | { type: 'tool_result'; callId: string; name: string; result: { ok: true; output: unknown } | { ok: false; error: string } }
  | { type: 'permission_request'; request: AcpPermissionView }
  | { type: 'usage'; model: string; input: number; output: number; cached?: number; reasoning?: number }
  | { type: 'done'; stopReason?: string }
  | { type: 'error'; code: string; message: string };

async function jsonPost<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`/api/acp/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `ACP 요청 실패 (${res.status})`);
  return data;
}

export async function getAcpStatus(): Promise<AcpStatusView> {
  const res = await fetch('/api/acp/status');
  const data = (await res.json().catch(() => ({}))) as AcpStatusView & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `ACP 상태 조회 실패 (${res.status})`);
  return data;
}

export function connectAcp(opts?: { readonly sessionKey?: string; readonly cwd?: string }): Promise<AcpStatusView> {
  return jsonPost<AcpStatusView>('connect', opts ?? {});
}

export function setAcpConfig(sessionKey: string, configId: string, value: string): Promise<AcpStatusView> {
  return jsonPost<AcpStatusView>('config', { sessionKey, configId, value });
}

export function respondAcpPermission(requestId: string, optionId: string | null): Promise<{ ok: boolean }> {
  return jsonPost<{ ok: boolean }>('permission', optionId ? { requestId, optionId } : { requestId, cancel: true });
}

export function cancelAcp(sessionKey: string): Promise<{ ok: boolean }> {
  return jsonPost<{ ok: boolean }>('cancel', { sessionKey });
}

export function resetAcp(sessionKey: string, restartProcess = false): Promise<AcpStatusView> {
  return jsonPost<AcpStatusView>('reset', { sessionKey, restartProcess });
}

export async function streamAcpPrompt(
  params: {
    readonly sessionKey: string;
    readonly prompt: string;
    readonly model?: string;
    readonly mode?: string;
  },
  onEvent: (event: AcpStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/acp/prompt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
    signal,
  });
  if (!res.ok || !res.body) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? `ACP 스트림 오류 (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      for (const line of frame.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        try {
          onEvent(JSON.parse(raw) as AcpStreamEvent);
        } catch {
          /* ignore malformed chunk */
        }
      }
      idx = buffer.indexOf('\n\n');
    }
  }
}
