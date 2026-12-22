// design-kit 패키지의 구역·조각 경계 규칙. 어기는 import는 `pnpm lint`에서 오류가 된다.
// kit 원칙: 조각끼리 서로 가져오지 않고, 조각마다 독립적으로 쓸 수 있어야 한다.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const sameCorePiece = {
  zone: '{{ from.element.captured.zone }}',
  piece: '{{ from.element.captured.piece }}',
};
const layer = (...types) => ({ element: { types: { anyOf: types } } });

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
        { type: 'tokens', pattern: 'src/tokens', partialMatch: false },
        { type: 'shared', pattern: 'src/shared', partialMatch: false },
        { type: 'core', pattern: 'src/core/*/*', capture: ['zone', 'piece'], partialMatch: false },
        { type: 'dev', pattern: 'dev', partialMatch: false },
        { type: 'test', pattern: 'test', partialMatch: false },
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
            // 외부 패키지(@base-ui/react, lucide-react, react 등)와 Node 내장 모듈 허용
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            // tokens, shared
            { from: layer('tokens'), allow: { to: layer('tokens') } },
            { from: layer('shared'), allow: { to: layer('shared', 'tokens') } },

            // core 조각은 자기 조각 폴더와 tokens, shared만 가져온다. 다른 core 조각은 가져오지 않는다
            {
              from: layer('core'),
              allow: {
                to: [layer('tokens', 'shared'), { element: { type: 'core', captured: sameCorePiece } }],
              },
            },

            // dev Design Book은 모든 src와 dev를 가져올 수 있다
            { from: layer('dev'), allow: { to: layer('tokens', 'shared', 'core', 'dev') } },
            // test는 출구·문서 규약·스타일 검사를 위해 모든 구역을 가져올 수 있다
            { from: layer('test'), allow: { to: layer('tokens', 'shared', 'core', 'dev', 'test') } },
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
