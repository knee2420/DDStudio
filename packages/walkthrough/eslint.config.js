import { packageBoundaries } from 'dev-book/eslint';

// 차례를 세는 일(core)은 화면을 모르고, 짚어 주는 화면(view)은 React와 design-kit만 쓴다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
    view: { path: 'src/view', uses: ['contract', 'core'], modules: ['react', 'design-kit/**'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core', 'view'] } },
});
