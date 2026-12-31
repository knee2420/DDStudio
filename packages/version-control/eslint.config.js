import { packageBoundaries } from 'dev-book/eslint';

// 흐름(review, apply, checkpoints)은 형식을 모르고 contract의 FormatRegistry만 안다. 형식끼리도 서로 모른다.
// 비교 라이브러리와 디스크는 adapter만, 화면 라이브러리는 ui만 안다. 형식을 모아 잇는 곳은 index.ts다.
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['formats'],
  layers: {
    contract: { path: 'src/contract' },
    lib: { path: 'src/lib', uses: ['contract'] },
    formats: { path: 'src/formats', uses: ['contract', 'lib'] },
    review: { path: 'src/review', uses: ['contract', 'lib'] },
    apply: { path: 'src/apply', uses: ['contract', 'lib'] },
    branch: { path: 'src/branch', uses: ['contract', 'lib', 'review'] },
    checkpoints: { path: 'src/checkpoints', uses: ['contract', 'lib', 'review'] },
    adapter: { path: 'src/adapter', uses: ['contract'], modules: ['@noble/hashes', 'diff', 'node-diff3', 'yaml', 'node:*'] },
    ui: { path: 'src/ui', uses: ['contract', 'formats', 'review', 'apply', 'locales'], modules: ['react', '@pierre/diffs', 'design-kit', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['contract', 'formats', 'review', 'apply', 'branch', 'checkpoints', 'adapter'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
    node: { path: 'src/node.ts', uses: ['adapter'] },
  },
});
