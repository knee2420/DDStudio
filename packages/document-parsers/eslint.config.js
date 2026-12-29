import { packageBoundaries } from 'dev-book/eslint';

// 화면과 본체가 함께 쓰므로 Node 모듈은 쓰지 않는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'], modules: ['fflate'] },
    adapter: { path: 'src/adapter', uses: ['contract', 'core'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core', 'adapter'] }, formats: { path: 'src/formats.ts', uses: ['core'] } },
});
