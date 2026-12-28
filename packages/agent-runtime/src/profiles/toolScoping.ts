import type { McpServerRef, ToolScopePolicy } from '../contract/profile';
import type { ToolDefinition } from '../contract/types';

function matchesPattern(name: string, pattern: string): boolean {
  if (pattern === '*') return true;
  if (pattern.endsWith('*')) return name.startsWith(pattern.slice(0, -1));
  return name === pattern;
}

export interface ScopedToolsResult {
  allowed: ToolDefinition[];
  blocked: { name: string; reason: string }[];
  activeMcpServers: McpServerRef[];
}

/** 프로파일 정책(allow/deny/allowWrite)과 바인딩된 MCP 서버 목록에 따라 도구를 격리한다 */
export function scopeToolsForProfile(
  allTools: readonly ToolDefinition[],
  policy: ToolScopePolicy,
  mcpServers: readonly McpServerRef[],
  boundMcpServerIds: readonly string[],
): ScopedToolsResult {
  const activeMcpServers = mcpServers.filter((srv) => srv.enabled !== false && boundMcpServerIds.includes(srv.id));
  const activeMcpIds = new Set(activeMcpServers.map((srv) => srv.id));

  const allowed: ToolDefinition[] = [];
  const blocked: { name: string; reason: string }[] = [];

  for (const tool of allTools) {
    if (tool.source && tool.source.startsWith('mcp:')) {
      const serverId = tool.source.slice(4);
      if (!activeMcpIds.has(serverId)) {
        blocked.push({ name: tool.name, reason: `MCP 서버(${serverId}) 미연결` });
        continue;
      }
    }
    if (tool.effect === 'write' && policy.allowWrite === false) {
      blocked.push({ name: tool.name, reason: '읽기 전용 프로파일' });
      continue;
    }
    if (policy.deny?.some((pattern) => matchesPattern(tool.name, pattern))) {
      blocked.push({ name: tool.name, reason: '차단 목록(deny)' });
      continue;
    }
    if (policy.allow && policy.allow.length > 0 && !policy.allow.some((pattern) => matchesPattern(tool.name, pattern))) {
      blocked.push({ name: tool.name, reason: '허용 목록(allow) 외' });
      continue;
    }
    allowed.push(tool);
  }

  return { allowed, blocked, activeMcpServers };
}
