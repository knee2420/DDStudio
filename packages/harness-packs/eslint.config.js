import { packageBoundaries } from 'dev-book/eslint';

// 선언적 하네스 팩은 개별 .json/.md 파일로 존재하며, index(Vite glob)와 node(fs mtime) 로더만 제공한다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {},
  entries: {
    index: { path: 'src/index.ts' },
    node: { path: 'src/node.ts', modules: ['node:*'] },
  },
});
