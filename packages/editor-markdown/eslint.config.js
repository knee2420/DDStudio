// editor 패키지의 층 규칙. 어기는 import는 `pnpm lint`에서 오류가 된다.
// 규칙 설명은 README.md의 "관리 규정"에 있다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

/** 같은 contrib 폴더인지 (src/contrib/<contrib>/...) */
const sameContrib = { contrib: '{{ from.element.captured.contrib }}' };

/** src 바로 아래 파일들. 폴더가 아니라 파일이라 파일 분류로 가린다 */
const ASSEMBLY = { element: { type: 'src' }, file: { categories: 'assembly' } };
const ASSEMBLY_BROWSER = { element: { type: 'src' }, file: { categories: 'assembly-browser' } };
const STYLE = { element: { type: 'src' }, file: { categories: 'style' } };
const ENTRY_COMMON = { element: { type: 'src' }, file: { categories: 'entry-common' } };
const ENTRY_BROWSER = { element: { type: 'src' }, file: { categories: 'entry-browser' } };

/** 화면 라이브러리. common 층에서는 쓰지 않는다 */
const SCREEN_MODULES = ['react', 'react-dom', '@tiptap/react'];

/** 층 이름으로 고르기 */
const layer = (...types) => ({ element: { types: { anyOf: types } } });

export default [
  {
    ignores: ['node_modules/**', '.vitest/**'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'dev/**/*.{ts,tsx}', 'test/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
    },
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': import.meta.dirname,
      'import/resolver': { node: { extensions: ['.ts', '.tsx'] } },
      // 폴더가 어느 층인지. 경로는 이 패키지 폴더 기준. 안쪽 폴더가 먼저 정해진다
      'boundaries/elements': [
        { type: 'common', pattern: 'src/common', partialMatch: false },
        { type: 'browser', pattern: 'src/browser', partialMatch: false },
        { type: 'contrib-common', pattern: 'src/contrib/*/common', capture: ['contrib'], partialMatch: false },
        { type: 'contrib-browser', pattern: 'src/contrib/*/browser', capture: ['contrib'], partialMatch: false },
        { type: 'contrib-test', pattern: 'src/contrib/*/test', capture: ['contrib'], partialMatch: false },
        { type: 'src', pattern: 'src', partialMatch: false },
        { type: 'locales', pattern: 'locales', partialMatch: false },
        { type: 'dev', pattern: 'dev', partialMatch: false },
        { type: 'test', pattern: 'test', partialMatch: false },
      ],
      // src 바로 아래 파일
      'boundaries/files': [
        { pattern: 'src/editor.all.ts', category: 'assembly' },
        { pattern: 'src/editor.all.browser.ts', category: 'assembly-browser' },
        { pattern: 'src/style.css', category: 'style' },
        { pattern: 'src/index.ts', category: 'entry-common' },
        { pattern: 'src/react.ts', category: 'entry-browser' },
      ],
    },
    rules: {
      // 어느 층에도 속하지 않는 파일을 만들지 않는다
      'boundaries/no-unknown-files': 2,
      'boundaries/dependencies': [
        2,
        {
          default: 'disallow',
          checkAllOrigins: true,
          // 아래 허용 목록에 없는 방향은 모두 막힌다. 여러 개가 맞으면 마지막 것이 이긴다.
          policies: [
            // 바깥 패키지와 Node 내장 모듈은 어디서나 (화면 라이브러리는 맨 아래에서 다시 막는다)
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            // 코어: common은 common만, browser는 common과 browser
            { from: layer('common'), allow: { to: layer('common') } },
            { from: layer('browser'), allow: { to: layer('common', 'browser', 'locales') } },
            // 문구는 화면 쪽만 읽는다. common은 문구 이름의 타입만 쓴다
            { from: layer('common'), allow: { to: layer('locales'), dependency: { kind: 'type' } } },

            // contrib: 코어와 자기 폴더만. 다른 contrib는 가져오지 않는다
            {
              from: layer('contrib-common'),
              allow: {
                to: [layer('common'), { element: { type: 'contrib-common', captured: sameContrib } }],
              },
            },
            {
              from: layer('contrib-browser'),
              allow: {
                to: [
                  layer('common', 'browser'),
                  { element: { types: { anyOf: ['contrib-common', 'contrib-browser'] }, captured: sameContrib } },
                ],
              },
            },
            // contrib 테스트: 자기 폴더, 출구, 테스트 도우미. 코어 내부는 가져오지 않는다
            {
              from: layer('contrib-test'),
              allow: {
                to: [
                  layer('dev', 'test'),
                  ENTRY_COMMON,
                  ENTRY_BROWSER,
                  {
                    element: {
                      types: { anyOf: ['contrib-common', 'contrib-browser', 'contrib-test'] },
                      captured: sameContrib,
                    },
                  },
                ],
              },
            },

            // contrib를 모으는 곳은 조립 목록 두 곳뿐: editor.all.ts(화면 없이), editor.all.browser.ts(화면)
            { from: ASSEMBLY, allow: { to: [layer('common', 'contrib-common')] } },
            {
              from: ASSEMBLY_BROWSER,
              allow: { to: [layer('common', 'browser', 'contrib-common', 'contrib-browser'), ASSEMBLY] },
            },

            // 출구: index.ts는 common 쪽, react.ts는 화면 쪽. 앱이 따로 쓰는 contrib 함수와 화면도 여기서 내보낸다
            { from: ENTRY_COMMON, allow: { to: [layer('common', 'contrib-common'), ASSEMBLY] } },
            { from: ENTRY_BROWSER, allow: { to: [layer('common', 'browser', 'contrib-browser'), ASSEMBLY_BROWSER] } },

            // (src는 dev와 test를 가져오지 못한다: 허용 목록에 없음)
            // 코어 테스트: 앱처럼 출구로만 가져온다. 내부 파일은 직접 가져오지 않는다
            { from: layer('test'), allow: { to: [layer('dev', 'test'), ENTRY_COMMON, ENTRY_BROWSER, STYLE] } },
            // dev 페이지: src의 코어 쪽, dev, test
            {
              from: layer('dev'),
              allow: { to: [layer('common', 'browser', 'dev', 'test'), ENTRY_COMMON, ENTRY_BROWSER, STYLE] },
            },

            // common 층은 화면 라이브러리를 쓰지 않는다
            {
              from: [layer('common', 'contrib-common'), ASSEMBLY, ENTRY_COMMON],
              disallow: { to: { module: { source: SCREEN_MODULES } } },
              message: 'common 층에서는 화면 라이브러리({{ to.module.source }})를 쓰지 않습니다. browser 층으로 옮기세요.',
            },
          ],
        },
      ],
    },
  },
  {
    // src는 층을 알 수 없는 것(문서·스타일 원본 등)을 가져오지 않는다.
    // dev와 test는 fixture와 doc.md(`?raw`), 스타일을 가져오므로 제외
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/contrib/*/test/**'],
    rules: {
      'boundaries/no-unknown-dependencies': 2,
    },
  },
];
