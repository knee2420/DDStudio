import { packageBoundaries } from 'dev-book/eslint';

// 파일을 읽고 색인을 담는 일은 밖에서 넣어 준다. 그래서 외부 모듈도 Node 모듈도 쓰지 않는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
