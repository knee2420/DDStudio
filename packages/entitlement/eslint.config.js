import { packageBoundaries } from 'dev-book/eslint';

// core는 어느 provider가 있는지 모르고, provider끼리도 서로 모른다
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['provider'],
  layers: {
    contract: { path: 'src/contract', modules: ['zod'] },
    core: { path: 'src/core', uses: ['contract'] },
    provider: { path: 'src/providers', uses: ['contract'], modules: ['jose'] },
    testkit: { path: 'src/testkit', uses: ['contract'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
