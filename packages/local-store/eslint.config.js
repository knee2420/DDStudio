// local-store 패키지의 2-kernel engine 경계 규칙.
// core가 쓰는 외부 라이브러리는 kysely뿐이고, 드라이버(better-sqlite3 · conf)와 Node 모듈은 adapter만 만난다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const ENTRY_CORE = { element: { type: 'src' }, file: { categories: 'entry-core' } };
const ENTRY_NODE = { element: { type: 'src' }, file: { categories: 'entry-node' } };
const layer = (...types) => ({ element: { types: { anyOf: types } } });

export default [
  {
    ignores: ['node_modules/**', '.vitest/**', '.sandbox/**', 'dev/dist/**'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'dev/**/*.{ts,tsx}', 'test/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
    },
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': import.meta.dirname,
      'import/resolver': { node: { extensions: ['.ts', '.tsx', '.css'] } },
      'boundaries/elements': [
        { type: 'core', pattern: 'src/core', partialMatch: false },
        { type: 'adapter', pattern: 'src/adapter', partialMatch: false },
        { type: 'src', pattern: 'src', partialMatch: false },
        { type: 'dev', pattern: 'dev', partialMatch: false },
        { type: 'test', pattern: 'test', partialMatch: false },
      ],
      'boundaries/files': [
        { pattern: 'src/index.ts', category: 'entry-core' },
        { pattern: 'src/node.ts', category: 'entry-node' },
      ],
    },
    rules: {
      'boundaries/no-unknown-files': 2,
      'boundaries/dependencies': [
        2,
        {
          default: 'disallow',
          checkAllOrigins: true,
          policies: [
            // 외부/내장 모듈 기본 허용 (아래에서 core와 "." 입구만 막는다)
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            { from: layer('core'), allow: { to: layer('core') } },
            { from: layer('adapter'), allow: { to: layer('core', 'adapter') } },

            // 출구 분리: index.ts는 계약(core)만, node.ts는 실제 드라이버까지
            { from: ENTRY_CORE, allow: { to: layer('core') } },
            { from: ENTRY_NODE, allow: { to: [layer('core', 'adapter'), ENTRY_CORE] } },

            { from: layer('dev'), allow: { to: [layer('core', 'adapter', 'dev'), ENTRY_CORE, ENTRY_NODE] } },
            { from: layer('test'), allow: { to: [layer('core', 'adapter', 'dev', 'test'), ENTRY_CORE, ENTRY_NODE] } },

            // core와 "." 입구: kysely 말고는 외부·Node 모듈을 쓰지 않는다
            {
              from: [layer('core'), ENTRY_CORE],
              disallow: { to: { module: { origin: ['external', 'core'], source: '!kysely' } } },
              message: 'core와 "." 입구에서는 kysely 외의 외부/Node 모듈({{ to.module.source }})을 쓰지 않습니다.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'boundaries/no-unknown-dependencies': 2,
    },
  },
];
