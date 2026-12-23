import type { AgentProvider } from '../contract/types';

export function createProviderRegistry(providers: readonly AgentProvider[]) {
  const byId = new Map<string, AgentProvider>();
  for (const provider of providers) {
    if (byId.has(provider.id)) throw new Error(`같은 이름의 provider가 있습니다: ${provider.id}`);
    byId.set(provider.id, provider);
  }
  return { get: (id: string) => byId.get(id), ids: () => [...byId.keys()] };
}
