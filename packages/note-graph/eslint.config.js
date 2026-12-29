import { packageBoundaries } from 'dev-book/eslint';

// 셈하는 일(core)은 화면을 모르고, 그리는 일(view)은 캔버스 하나만 쓴다. 외부 모듈은 쓰지 않는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
    view: { path: 'src/view', uses: ['contract', 'core'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core', 'view'] } },
});
