import { z } from 'zod';
import type { RuntimeObserver } from '../contract/telemetry';
import type { Approve, BoundTool, ToolDefinition, ToolImage, ToolResult } from '../contract/types';

const DEFAULT_MAX_OUTPUT_CHARS = 32_000;

/** 입력 타입을 살려 도구를 적는다. */
export function defineTool<Input extends z.ZodObject>(tool: ToolDefinition<Input>): ToolDefinition {
  return tool as unknown as ToolDefinition;
}

class Illustrated {
  constructor(
    readonly output: unknown,
    readonly images: readonly ToolImage[],
  ) {}
}
/** 도구가 글과 함께 그림을 돌려줄 때. `run`에서 이것을 돌려준다 */
export const withImages = (output: unknown, images: readonly ToolImage[]): unknown => (images.length > 0 ? new Illustrated(output, images) : output);

function truncateOutput(output: unknown, maxChars: number): unknown {
  if (typeof output === 'string' && output.length > maxChars) {
    return `${output.slice(0, maxChars)}\n... [truncated ${output.length - maxChars} chars]`;
  }
  return output;
}

export interface BindToolsOptions {
  sessionId: string;
  signal: AbortSignal;
  approve: Approve;
  maxOutputChars?: number;
  observer?: RuntimeObserver;
  onApprovalState?: (waiting: boolean) => void;
}

export function bindTools(tools: readonly ToolDefinition[], options: BindToolsOptions): BoundTool[] {
  const { sessionId, signal, approve, maxOutputChars = DEFAULT_MAX_OUTPUT_CHARS, observer, onApprovalState } = options;
  let seq = 0;

  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input: tool.input,
    inputSchema: tool.inputSchema,
    effect: tool.effect,
    source: tool.source,
    async call(raw): Promise<ToolResult> {
      const startedAt = Date.now();
      const callId = `tool-${++seq}`;
      const parsed = tool.input.safeParse(raw);
      if (!parsed.success) {
        const result: ToolResult = { ok: false, error: `입력이 맞지 않습니다: ${z.prettifyError(parsed.error)}` };
        observer?.onToolCall?.({ sessionId, callId, name: tool.name, ok: false, durationMs: Date.now() - startedAt });
        return result;
      }
      try {
        if (tool.effect === 'write') {
          onApprovalState?.(true);
          let granted = false;
          try {
            granted = await approve({ sessionId, toolName: tool.name, input: parsed.data, signal });
          } finally {
            onApprovalState?.(false);
          }
          if (!granted) {
            const result: ToolResult = { ok: false, error: '사용자가 거절했습니다' };
            observer?.onToolCall?.({ sessionId, callId, name: tool.name, ok: false, durationMs: Date.now() - startedAt });
            return result;
          }
        }
        // 승인을 기다리는 동안 취소됐으면 실행하지 않는다
        if (signal.aborted) {
          const result: ToolResult = { ok: false, error: '취소됐습니다' };
          observer?.onToolCall?.({ sessionId, callId, name: tool.name, ok: false, durationMs: Date.now() - startedAt });
          return result;
        }
        const toolAbort = tool.timeoutMs ? AbortSignal.any([signal, AbortSignal.timeout(tool.timeoutMs)]) : signal;
        const returned = await tool.run(parsed.data, { signal: toolAbort });
        const { output: raw, images } = returned instanceof Illustrated ? returned : { output: returned, images: undefined };
        const output = truncateOutput(raw ?? null, maxOutputChars);
        observer?.onToolCall?.({ sessionId, callId, name: tool.name, ok: true, durationMs: Date.now() - startedAt });
        return { ok: true, output, ...(images && { images }) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        observer?.onToolCall?.({ sessionId, callId, name: tool.name, ok: false, durationMs: Date.now() - startedAt });
        return { ok: false, error: message };
      }
    },
  }));
}
