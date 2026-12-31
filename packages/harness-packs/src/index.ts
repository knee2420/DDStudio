/// <reference types="vite/types/importMeta.d.ts" />
/**
 * 브라우저 · Playground · Vitest 공용 진입점.
 * 디스크의 실제 `.json` / `.md` / `SKILL.md` 파일을 `import.meta.glob(..., { query: '?raw' })`로 그대로 수집한다.
 */

export type HarnessPackFiles = Readonly<Record<string, string>>;
export type HarnessPackBundle = Readonly<Record<string, HarnessPackFiles>>;

const RAW_FILES = import.meta.glob<string>('../{core,authoring,blocknote-markdown,outline,resource,desktop,webPage,workspace}/**/*.{json,md}', {
  eager: true,
  query: '?raw',
  import: 'default',
});

function buildBundle(rawMap: Readonly<Record<string, string>>): HarnessPackBundle {
  const grouped: Record<string, Record<string, string>> = {};
  for (const [key, content] of Object.entries(rawMap)) {
    const clean = key.replace(/^\.\.\//, '');
    const slash = clean.indexOf('/');
    if (slash <= 0) continue;
    const pack = clean.slice(0, slash);
    const rel = clean.slice(slash + 1);
    (grouped[pack] ??= {})[rel] = content;
  }
  return grouped;
}

export const BUILTIN_HARNESS_PACKS: HarnessPackBundle = buildBundle(RAW_FILES);
export const PACK_NAMES: readonly string[] = Object.keys(BUILTIN_HARNESS_PACKS).sort();
