import { packageBoundaries } from 'dev-book/eslint';

// core는 라이브러리도 화면도 파일도 모른다. 비교 라이브러리와 디스크는 adapter만, 화면 라이브러리는 ui만 안다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    adapter: { path: 'src/adapter', uses: ['core'], modules: ['@noble/hashes', 'diff', 'node-diff3', 'yaml', 'node:*'] },
    ui: { path: 'src/ui', uses: ['core', 'locales'], modules: ['react', '@pierre/diffs', 'design-kit', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core', 'adapter'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
    node: { path: 'src/node.ts', uses: ['adapter'] },
  },
});
