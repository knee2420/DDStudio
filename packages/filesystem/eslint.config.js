// filesystem 패키지의 2-kernel engine 경계 규칙.
// core는 외부 FS 라이브러리 및 node:fs를 직접 호출하지 않고, adapter만이 외부 라이브러리와 만난다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const ENTRY_CORE = { element: { type: 'src' }, file: { categories: 'entry-core' } };
const ENTRY_NODE = { element: { type: 'src' }, file: { categories: 'entry-node' } };
const ADAPTER_MEMORY = { element: { type: 'adapter' }, file: { categories: 'adapter-memory' } };
const ADAPTER_LOCAL = { element: { type: 'adapter' }, file: { categories: 'adapter-local' } };
const layer = (...types) => ({ element: { types: { anyOf: types } } });
const EXTERNAL_FS_LIBS = ['chokidar', 'write-file-atomic', 'tinyglobby', 'ignore', 'trash', 'node:fs', 'node:fs/promises', 'node:path', 'node:crypto'];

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
        { pattern: 'src/adapter/memoryProvider.ts', category: 'adapter-memory' },
        { pattern: 'src/adapter/localLightProvider.ts', category: 'adapter-local' },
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
            // 외부/내장 모듈 기본 허용 (아래에서 core 대상 차단)
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            // core는 core만 참조 (adapter/node/외부 금지)
            { from: layer('core'), allow: { to: layer('core') } },

            // adapter는 core와 자기 adapter만 참조
            { from: layer('adapter'), allow: { to: layer('core', 'adapter') } },

            // 출구 분리: index.ts는 core + memoryProvider만, node.ts는 core + adapter 전체
            { from: ENTRY_CORE, allow: { to: [layer('core'), ADAPTER_MEMORY] } },
            { from: ENTRY_NODE, allow: { to: [layer('core'), ADAPTER_MEMORY, ADAPTER_LOCAL] } },

            // dev와 test는 출구 및 모든 층 참조 가능
            { from: layer('dev'), allow: { to: [layer('core', 'adapter', 'dev'), ENTRY_CORE, ENTRY_NODE] } },
            { from: layer('test'), allow: { to: [layer('core', 'adapter', 'dev', 'test'), ENTRY_CORE, ENTRY_NODE] } },

            // core 및 browser 출구(index.ts + memoryProvider)는 Node 전용 FS 모듈을 쓰지 않는다
            {
              from: [layer('core'), ENTRY_CORE, ADAPTER_MEMORY],
              disallow: { to: { module: { source: EXTERNAL_FS_LIBS } } },
              message: 'core 및 브라우저 호환 입구에서는 외부 FS/Node 전용 모듈({{ to.module.source }})을 쓰지 않습니다.',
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
