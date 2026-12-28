import tseslint from 'typescript-eslint';

// 층과 도는 곳의 규칙은 저장소의 .dependency-cruiser.cjs에 있다. 여기서는 TypeScript가 놓치는 것만 본다.
const typesOf = (project) => ({ parserOptions: { project, tsconfigRootDir: import.meta.dirname } });
// 파일 하나만 봐도 그쪽 타입을 모두 읽어야 한다. 화면과 본체를 나눠 한쪽만 읽게 한다
const NODE_FILES = ['src/**/{node,electron-main}/**', 'src/**/*.{host,agent}.main.ts', 'src/base/parts/**', 'test/{node,e2e}/**'];

export default tseslint.config(
  { ignores: ['out/', 'test-results/'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.base],
    languageOptions: typesOf('./tsconfig.web.json'),
    rules: {
      // 기다리지 않은 약속은 실패해도 아무도 모른다
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-restricted-imports': ['error', { patterns: [{ group: ['*/packages/*'], message: '패키지는 이름으로 가져오세요' }] }],
    },
  },
  { files: NODE_FILES, languageOptions: typesOf('./tsconfig.node.json') },
);
