import { packageBoundaries } from 'dev-book/eslint';

// 화면과 본체가 함께 쓰므로 외부 모듈도 Node 모듈도 쓰지 않는다. 앱의 데이터 모양은 dev에서만 이어 붙인다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
