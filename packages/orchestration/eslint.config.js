import { packageBoundaries } from 'dev-book/eslint';

// 외부 패키지도 Node도 쓰지 않는다. 일을 돌리는 곳과 작업 공간은 밖에서 받는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: { core: { path: 'src/core' } },
  entries: { index: { path: 'src/index.ts', uses: ['core'] } },
});
