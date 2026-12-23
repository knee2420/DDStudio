import { packageBoundaries } from 'dev-book/eslint';

// registry 규약: core는 provider 이름을 모르고, provider끼리도 서로 모른다.
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['provider'],
  layers: {
    contract: { path: 'src/contract', modules: ['zod'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['zod'] },
    provider: { path: 'src/providers', uses: ['contract'], modules: ['@google/adk'] },
    testkit: { path: 'src/testkit', uses: ['contract', 'core', 'provider'], modules: ['zod'] },
  },
  entries: { index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
