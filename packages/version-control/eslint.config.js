// version-control 패키지의 2-kernel engine 경계 규칙.
// core는 외부 diff/merge 라이브러리 및 UI/DOM 모듈을 직접 호출하지 않고, adapter만이 외부 라이브러리와 만난다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const ENTRY_REACT = { element: { type: 'src' }, file: { categories: 'entry-react' } };
const ENTRY = { element: { type: 'src' }, file: { categories: 'entry' } };
const layer = (...types) => ({ element: { types: { anyOf: types } } });
const EXTERNAL_DIFF_LIBS = ['diff', 'node-diff3', 'microdiff', 'node:fs', 'node:fs/promises', 'node:crypto', 'node:zlib', 'react', 'react-dom', 'design-kit', 'design-kit/*', 'lucide-react', '@pierre/diffs', '@pierre/diffs/*'];

export default [
  {
    ignores: ['node_modules/**', '.vitest/**', 'dev/dist/**'],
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
        { type: 'ui', pattern: 'src/ui', partialMatch: false },
        { type: 'src', pattern: 'src', partialMatch: false },
        { type: 'dev', pattern: 'dev', partialMatch: false },
        { type: 'test', pattern: 'test', partialMatch: false },
      ],
      'boundaries/files': [
        { pattern: 'src/index.ts', category: 'entry' },
        { pattern: 'src/react.ts', category: 'entry-react' },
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

            // core는 core만 참조 (adapter/외부 금지)
            { from: layer('core'), allow: { to: layer('core') } },

            // adapter는 core와 adapter만 참조
            { from: layer('adapter'), allow: { to: layer('core', 'adapter') } },

            // Facade 출구(index.ts)는 core와 adapter 조합
            { from: ENTRY, allow: { to: layer('core', 'adapter') } },

            // 비교 화면(ui)은 엔진 내부를 모르고, react.ts로만 나간다
            { from: ENTRY_REACT, allow: { to: layer('ui') } },

            // dev와 test는 출구 및 모든 층 참조 가능
            { from: layer('dev'), allow: { to: [layer('core', 'adapter', 'dev'), ENTRY, ENTRY_REACT] } },
            { from: layer('test'), allow: { to: [layer('core', 'adapter', 'dev', 'test'), ENTRY, ENTRY_REACT] } },

            // core는 외부 diff/merge 라이브러리 및 UI 모듈을 절대 직접 쓰지 않는다
            {
              from: layer('core'),
              disallow: { to: { module: { source: EXTERNAL_DIFF_LIBS } } },
              message: 'core 층에서는 외부 라이브러리({{ to.module.source }})를 직접 호출하지 않습니다. adapter 층으로 옮기세요.',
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
