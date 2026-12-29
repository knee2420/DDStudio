import { packageBoundaries } from 'dev-book/eslint';

// 화면과 본체가 함께 쓰므로 contracts 말고는 외부 모듈도 Node 모듈도 쓰지 않는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract', modules: ['contracts'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['contracts'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
