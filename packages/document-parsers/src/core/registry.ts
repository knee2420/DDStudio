import type { DocumentParserSpec, ParserCategory } from '../contract/types';
import { BUILTIN_PARSERS } from './formats';

const extOf = (name: string) => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
const mimeOf = (mimeType: string) => mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? '';

export interface ParserRegistry {
  register(spec: DocumentParserSpec): void;
  unregister(id: string): boolean;
  get(id: string): DocumentParserSpec | undefined;
  forName(name: string): DocumentParserSpec | undefined;
  forMime(mimeType: string): DocumentParserSpec | undefined;
  list(category?: ParserCategory): readonly DocumentParserSpec[];
  extensions(category?: ParserCategory): readonly string[];
}

export function createParserRegistry(seed: readonly DocumentParserSpec[] = []): ParserRegistry {
  const specs = new Map<string, DocumentParserSpec>();
  const normalize = (spec: DocumentParserSpec): DocumentParserSpec => ({
    ...spec,
    extensions: spec.extensions.map((ext) => ext.replace(/^\./, '').toLowerCase()),
    ...(spec.mimeTypes && { mimeTypes: spec.mimeTypes.map(mimeOf) }),
  });

  const registry: ParserRegistry = {
    register(spec) {
      specs.set(spec.id, normalize(spec));
    },
    unregister(id) {
      return specs.delete(id);
    },
    get(id) {
      return specs.get(id);
    },
    forName(name) {
      const ext = extOf(name);
      return ext ? [...specs.values()].find((spec) => spec.extensions.includes(ext)) : undefined;
    },
    forMime(mimeType) {
      const base = mimeOf(mimeType);
      return base ? [...specs.values()].find((spec) => spec.mimeTypes?.includes(base)) : undefined;
    },
    list(category) {
      const all = [...specs.values()];
      return category ? all.filter((spec) => spec.category === category) : all;
    },
    extensions(category) {
      return [...new Set(registry.list(category).flatMap((spec) => spec.extensions))];
    },
  };

  for (const spec of seed) registry.register(spec);
  return registry;
}

/** 기본 파서와 런타임 확장을 담는 공용 레지스트리 */
export const parserRegistry = createParserRegistry(BUILTIN_PARSERS);
