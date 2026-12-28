export const TOOL_SERVER = 'ddstudio';

const plain = (name: string) => name.replace(/[^A-Za-z0-9_-]/g, '_');

/** 도구 서버를 부르는 도구 하나로 모아 부르는 에이전트(Antigravity)는 어느 서버의 무엇인지를 값에 적는다 */
function readRelayed(title: string, input: unknown): { server: unknown; tool: string } | null {
  if (typeof input !== 'object' || input === null) return null;
  const { ServerName: server, ToolName: tool, Arguments: _, ...rest } = input as Record<string, unknown>;
  // 다른 도구에 같은 이름의 값을 끼워 넣은 것은 믿지 않는다
  return typeof tool === 'string' && title.trim() === `MCP Tool ${tool}` && Object.keys(rest).length === 0 ? { server, tool } : null;
}

/** 우리가 내놓은 도구인지. 다른 에이전트는 앞에 서버의 이름을 붙여 부른다. 이름이 꼭 같을 때만 우리 것이다 */
export function isAppTool(title: string, names: readonly string[], input?: unknown): boolean {
  const relayed = readRelayed(title, input);
  if (relayed && relayed.server !== TOOL_SERVER) return false;
  const called = plain(relayed ? relayed.tool : title.trim().replace(/^mcp__/, '').replace(/^ddstudio(__|[./: ]+)/, ''));
  return names.some((name) => plain(name) === called);
}
