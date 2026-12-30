import { packageBoundaries } from 'dev-book/eslint';

// 외부 패키지도 Node도 쓰지 않는다. 프로세스와 디스크는 places와 store로 받는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: { core: { path: 'src/core' } },
  entries: { index: { path: 'src/index.ts', uses: ['core'] } },
});
