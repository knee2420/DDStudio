// workspace-layout 패키지의 층 규칙. 어기는 import는 `pnpm lint`에서 오류가 된다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const ENTRY_COMMON = { element: { type: 'src' }, file: { categories: 'entry-common' } };
const ENTRY_BROWSER = { element: { type: 'src' }, file: { categories: 'entry-browser' } };
const layer = (...types) => ({ element: { types: { anyOf: types } } });
const SCREEN_MODULES = ['react', 'react-dom', 'dockview-react', 'tinykeys', 'design-kit', 'design-kit/*', 'lucide-react'];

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
        { type: 'common', pattern: 'src/common', partialMatch: false },
        { type: 'browser', pattern: 'src/browser', partialMatch: false },
        { type: 'src', pattern: 'src', partialMatch: false },
        { type: 'dev', pattern: 'dev', partialMatch: false },
        { type: 'test', pattern: 'test', partialMatch: false },
      ],
      'boundaries/files': [
        { pattern: 'src/index.ts', category: 'entry-common' },
        { pattern: 'src/react.ts', category: 'entry-browser' },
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
            // 외부 패키지 및 Node 내장 모듈 허용
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            // common은 common만 가져올 수 있다 (browser/dev/test 불가)
            { from: [layer('common'), ENTRY_COMMON], allow: { to: layer('common') } },

            // browser는 common과 browser를 가져올 수 있다
            { from: [layer('browser'), ENTRY_BROWSER], allow: { to: layer('common', 'browser') } },

            // dev와 test는 출구 및 모든 층 참조 가능
            { from: layer('dev'), allow: { to: [layer('common', 'browser', 'dev'), ENTRY_COMMON, ENTRY_BROWSER] } },
            { from: layer('test'), allow: { to: [layer('common', 'browser', 'dev', 'test'), ENTRY_COMMON, ENTRY_BROWSER] } },

            // common 층은 화면/브라우저 라이브러리를 절대 쓰지 않는다
            {
              from: [layer('common'), ENTRY_COMMON],
              disallow: { to: { module: { source: SCREEN_MODULES } } },
              message: 'common 층에서는 화면 라이브러리({{ to.module.source }})를 쓰지 않습니다. browser 층으로 옮기세요.',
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
