import { z } from 'zod';
import type { Approve, BoundTool, ToolDefinition, ToolResult } from '../contract/types';

/** 입력 타입을 살려 도구를 적는다. */
export function defineTool<Input extends z.ZodObject>(tool: ToolDefinition<Input>): ToolDefinition {
  return tool as unknown as ToolDefinition;
}

export function bindTools(
  tools: readonly ToolDefinition[],
  { sessionId, signal, approve }: { sessionId: string; signal: AbortSignal; approve: Approve },
): BoundTool[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input: tool.input,
    async call(raw): Promise<ToolResult> {
      const parsed = tool.input.safeParse(raw);
      if (!parsed.success) return { ok: false, error: `입력이 맞지 않습니다: ${z.prettifyError(parsed.error)}` };
      try {
        if (tool.effect === 'write' && !(await approve({ sessionId, toolName: tool.name, input: parsed.data, signal }))) {
          return { ok: false, error: '사용자가 거절했습니다' };
        }
        // 승인을 기다리는 동안 취소됐으면 실행하지 않는다
        if (signal.aborted) return { ok: false, error: '취소됐습니다' };
        return { ok: true, output: (await tool.run(parsed.data, { signal })) ?? null };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
  }));
}
