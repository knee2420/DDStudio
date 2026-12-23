import tseslint from 'typescript-eslint';

// 개발 전용 틀이라 층이 없다. 문법 해석만 확인한다.
export default [
  { ignores: ['node_modules/**'] },
  { files: ['src/**/*.{ts,tsx}'], languageOptions: { parser: tseslint.parser } },
];
