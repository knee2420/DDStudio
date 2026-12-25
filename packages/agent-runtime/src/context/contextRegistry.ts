import type { ContextItem, ContextResolver, ContextResolverResult } from '../contract/context';

export function createContextRegistry(initial: readonly ContextResolver[] = []) {
  const resolvers = new Map<string, ContextResolver>();
  for (const resolver of initial) resolvers.set(resolver.kind, resolver);

  return {
    register<Meta extends Record<string, unknown>>(resolver: ContextResolver<Meta>): () => void {
      resolvers.set(resolver.kind, resolver as unknown as ContextResolver);
      return () => {
        if (resolvers.get(resolver.kind) === (resolver as unknown as ContextResolver)) {
          resolvers.delete(resolver.kind);
        }
      };
    },
    get(kind: string): ContextResolver | undefined {
      return resolvers.get(kind);
    },
    kinds(): string[] {
      return [...resolvers.keys()];
    },
    list(): ContextResolver[] {
      return [...resolvers.values()];
    },
    async resolve(item: ContextItem, signal?: AbortSignal): Promise<ContextResolverResult> {
      if (item.content !== undefined) return { content: item.content, metadata: item.meta };
      const resolver = resolvers.get(item.kind);
      if (!resolver) {
        return {
          content: `[${item.kind}] ${item.title}${item.uri ? ` (${item.uri})` : ''}`,
          metadata: item.meta,
        };
      }
      return resolver.resolve(item, signal);
    },
  };
}
export type ContextRegistry = ReturnType<typeof createContextRegistry>;
