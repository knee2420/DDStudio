// 패키지마다 같은 모양인 2-kernel 층 규칙을 표 하나로 만든다. 어기는 import는 `pnpm lint`에서 오류가 된다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

/**
 * @typedef {object} Rule
 * @property {string} path      층이면 폴더(src/core), 입구면 파일(src/index.ts)
 * @property {string[]} [uses]  가져와도 되는 층과 입구 이름(문구 파일은 'locales'). 자기 층은 항상 된다
 * @property {string[] | '*'} [modules]  써도 되는 외부·Node 모듈. 적지 않으면 하나도 안 된다
 */

/**
 * @param {{ root: string, layers: Record<string, Rule>, entries: Record<string, Rule>, separate?: string[] }} options
 *   separate: 하위 폴더끼리 서로 가져올 수 없는 층 (registry의 providers)
 */
export function packageBoundaries({ root, layers, entries, separate = [] }) {
  const layerNames = Object.keys(layers);
  const entryNames = Object.keys(entries);
  const target = (name) => {
    if (name in entries) return { element: { type: 'src' }, file: { categories: `entry-${name}` } };
    if (name in layers || name === 'dev' || name === 'test' || name === 'locales') return { element: { type: name } };
    throw new Error(`모르는 층: ${name}`);
  };
  const all = [...layerNames, ...entryNames].map(target);

  const policies = [{ allow: { to: { module: { origin: ['external', 'core'] } } } }];
  for (const [name, rule] of Object.entries({ ...layers, ...entries })) {
    const from = target(name);
    const self = name in layers && !separate.includes(name) ? [name] : [];
    const uses = [...self, ...(rule.uses ?? [])].map(target);
    if (uses.length > 0) policies.push({ from, allow: { to: uses } });
    if (separate.includes(name)) {
      policies.push({ from, allow: { to: { element: { type: name, captured: { unit: '{{ from.element.captured.unit }}' } } } } });
    }
    if (rule.modules === '*') continue;
    policies.push({
      from,
      disallow: { to: { module: { origin: ['external', 'core'] } } },
      message: `${name} 층에서는 외부·Node 모듈({{ to.module.source }})을 쓰지 않습니다. 허용: ${(rule.modules ?? []).join(', ') || '없음'}`,
    });
    if (rule.modules?.length) policies.push({ from, allow: { to: { module: { source: rule.modules } } } });
  }
  policies.push({ from: target('dev'), allow: { to: [...all, target('locales'), target('dev')] } });
  policies.push({ from: target('test'), allow: { to: [...all, target('locales'), target('dev'), target('test')] } });

  const elements = layerNames.map((type) =>
    separate.includes(type)
      ? { type, pattern: `${layers[type].path}/*`, capture: ['unit'], partialMatch: false }
      : { type, pattern: layers[type].path, partialMatch: false },
  );

  return [
    { ignores: ['node_modules/**', '.vitest/**', '.sandbox/**', 'dev/dist/**'] },
    {
      files: ['src/**/*.{ts,tsx}', 'dev/**/*.{ts,tsx}', 'test/**/*.{ts,tsx}'],
      languageOptions: { parser: tseslint.parser },
      plugins: { boundaries },
      settings: {
        'boundaries/root-path': root,
        'import/resolver': { node: { extensions: ['.ts', '.tsx', '.css'] } },
        'boundaries/elements': [
          ...elements,
          { type: 'src', pattern: 'src', partialMatch: false },
          { type: 'dev', pattern: 'dev', partialMatch: false },
          { type: 'locales', pattern: 'locales', partialMatch: false },
          { type: 'test', pattern: 'test', partialMatch: false },
        ],
        'boundaries/files': entryNames.map((name) => ({ pattern: entries[name].path, category: `entry-${name}` })),
      },
      rules: {
        'boundaries/no-unknown-files': 2,
        'boundaries/dependencies': [2, { default: 'disallow', checkAllOrigins: true, policies }],
      },
    },
    { files: ['src/**/*.{ts,tsx}'], rules: { 'boundaries/no-unknown-dependencies': 2 } },
  ];
}
