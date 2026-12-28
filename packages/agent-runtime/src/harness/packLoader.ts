import type {
  InlineActionSpec,
  PackBundle,
  PackManifest,
  PackToolSpec,
  ProposalConfig,
  RegexSpec,
  SandboxPolicy,
} from '../contract/harness';

/**
 * 선언적 하네스 팩 로더 (`harness-kit/packs.py` 대응).
 * - `"<pack>:<relative/path>"` 안전 경로 해석 (경로 탈출 차단)
 * - `updateFile()` 기반 핫리로드(수정 시 캐시 무효화)
 * - `compose()` 규칙 조립 · `toolSpecs()` / `toolAliases()` / `toolSources()` · `message()` 템플릿 포맷
 */
export interface PackLoader {
  readonly revision: number;
  packs(): readonly string[];
  has(ref: string): boolean;
  text(ref: string): string;
  data<T = unknown>(ref: string): T;
  manifest(pack: string): PackManifest;
  compose(name: string, pack?: string): string;
  /** 조립할 때 이어 붙이는 조각들. 이으면 `compose`와 같다 */
  sections(name: string, pack?: string): readonly { readonly ref: string; readonly text: string }[];
  message(ref: string, key: string, values?: Readonly<Record<string, string | number>>): string;
  toolSpecs(pack: string, file?: string): readonly PackToolSpec[];
  toolAliases(pack: string): Readonly<Record<string, { readonly target: string }>>;
  toolSources(): Readonly<Record<string, string>>;
  sandboxPolicy(): SandboxPolicy;
  proposalConfig(): ProposalConfig;
  inlineActions(surface?: 'markdown' | 'outline'): readonly InlineActionSpec[];
  compileRegex(spec: RegexSpec): RegExp;
  listFiles(pack?: string): readonly string[];
  /** 런타임 중 팩 파일 내용을 즉시 교체(핫리로드). */
  updateFile(ref: string, content: string): void;
}

function parseRef(ref: string): { pack: string; rel: string } {
  const idx = ref.indexOf(':');
  if (idx <= 0 || idx === ref.length - 1) {
    throw new Error(`팩 참조 형식은 '<pack>:<path>' 이어야 합니다: ${ref}`);
  }
  const pack = ref.slice(0, idx).trim();
  const rel = ref.slice(idx + 1).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!pack || !rel || rel.split('/').some((seg) => seg === '..' || seg === '')) {
    throw new Error(`허용되지 않는 팩 경로입니다: ${ref}`);
  }
  return { pack, rel };
}

export function createPackLoader(initialBundle: PackBundle): PackLoader {
  const store = new Map<string, Map<string, string>>();
  const jsonCache = new Map<string, { rev: number; value: unknown }>();
  let rev = 1;

  for (const [packName, files] of Object.entries(initialBundle)) {
    const fileMap = new Map<string, string>();
    for (const [rel, content] of Object.entries(files)) {
      fileMap.set(rel.replace(/\\/g, '/').replace(/^\/+/, ''), content);
    }
    store.set(packName, fileMap);
  }

  const readText = (ref: string): string => {
    const { pack, rel } = parseRef(ref);
    const content = store.get(pack)?.get(rel);
    if (content === undefined) {
      throw new Error(`하네스 팩 파일이 없습니다: ${ref}`);
    }
    return content;
  };

  const readJson = <T = unknown>(ref: string): T => {
    const cached = jsonCache.get(ref);
    if (cached && cached.rev === rev) {
      return cached.value as T;
    }
    const parsed = JSON.parse(readText(ref)) as T;
    jsonCache.set(ref, { rev, value: parsed });
    return parsed;
  };

  const getManifest = (pack: string): PackManifest => readJson<PackManifest>(`${pack}:pack.json`);

  const listPacks = (): readonly string[] =>
    [...store.entries()]
      .filter(([, files]) => files.has('pack.json'))
      .map(([name]) => name)
      .sort();

  const formatTemplate = (template: string, values?: Readonly<Record<string, string | number>>): string => {
    if (!values) return template;
    return template.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, key: string) => {
      const val = values[key];
      return val !== undefined ? String(val) : whole;
    });
  };

  const sections = (name: string, pack = 'core') => {
    const recipe = getManifest(pack).compose?.[name];
    if (!recipe) {
      throw new Error(`'${pack}' 팩에 조립 레시피 '${name}' 이 없습니다.`);
    }
    return recipe.map((ref) => ({ ref, text: readText(ref) }));
  };

  return {
    get revision() {
      return rev;
    },

    packs: listPacks,

    has(ref) {
      try {
        const { pack, rel } = parseRef(ref);
        return Boolean(store.get(pack)?.has(rel));
      } catch {
        return false;
      }
    },

    text: readText,
    data: readJson,
    manifest: getManifest,

    sections,
    compose: (name, pack) => sections(name, pack).map(({ text }) => text).join(''),

    message(ref, key, values) {
      let cursor: unknown = readJson(ref);
      for (const part of key.split('.')) {
        if (cursor && typeof cursor === 'object' && part in cursor) {
          cursor = (cursor as Record<string, unknown>)[part];
        } else {
          throw new Error(`메시지 키를 찾을 수 없습니다: ${ref}#${key}`);
        }
      }
      if (typeof cursor !== 'string') {
        throw new Error(`메시지 값이 문자열이 아닙니다: ${ref}#${key}`);
      }
      return formatTemplate(cursor, values);
    },

    toolSpecs(pack, file) {
      const decls = getManifest(pack).tools ?? [];
      const files = file ? [file] : decls.map((d) => d.file);
      const specs: PackToolSpec[] = [];
      for (const f of files) {
        const list = readJson<readonly PackToolSpec[]>(`${pack}:${f}`);
        specs.push(...list);
      }
      return specs;
    },

    toolAliases(pack) {
      const out: Record<string, { readonly target: string }> = {};
      for (const decl of getManifest(pack).tools ?? []) {
        if (decl.aliases) {
          Object.assign(out, readJson<Record<string, { readonly target: string }>>(`${pack}:${decl.aliases}`));
        }
      }
      return out;
    },

    toolSources() {
      const out: Record<string, string> = {};
      for (const pack of listPacks()) {
        for (const decl of getManifest(pack).tools ?? []) {
          const specs = readJson<readonly PackToolSpec[]>(`${pack}:${decl.file}`);
          for (const spec of specs) {
            out[spec.name] = decl.source ?? pack;
          }
        }
      }
      return out;
    },

    sandboxPolicy: () => readJson<SandboxPolicy>('core:sandbox/policy.json'),
    proposalConfig: () => readJson<ProposalConfig>('authoring:proposal.json'),

    inlineActions(surface) {
      const all = readJson<readonly InlineActionSpec[]>('authoring:inline-actions.json');
      if (!surface) return all;
      return all.filter((action) => action.surfaces.includes(surface));
    },

    compileRegex(spec) {
      return new RegExp(spec.pattern, spec.flags ?? '');
    },

    listFiles(pack) {
      if (pack) {
        return [...(store.get(pack)?.keys() ?? [])].sort().map((rel) => `${pack}:${rel}`);
      }
      const out: string[] = [];
      for (const p of [...store.keys()].sort()) {
        for (const rel of [...(store.get(p)?.keys() ?? [])].sort()) {
          out.push(`${p}:${rel}`);
        }
      }
      return out;
    },

    updateFile(ref, content) {
      const { pack, rel } = parseRef(ref);
      let map = store.get(pack);
      if (!map) {
        map = new Map();
        store.set(pack, map);
      }
      map.set(rel, content);
      rev += 1;
      jsonCache.delete(ref);
    },
  };
}
