import { packageBoundaries } from 'dev-book/eslint';

// registry 규약: core 및 내부 모듈은 provider 이름을 모르고, provider끼리도 서로 모른다.
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['provider'],
  layers: {
    contract: { path: 'src/contract', modules: ['zod'] },
    harness: { path: 'src/harness', uses: ['contract'], modules: ['zod'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['zod'] },
    profiles: { path: 'src/profiles', uses: ['contract'], modules: ['zod'] },
    context: { path: 'src/context', uses: ['contract'], modules: ['zod'] },
    interactions: { path: 'src/interactions', uses: ['contract'], modules: ['zod'] },
    orchestration: { path: 'src/orchestration', uses: ['contract', 'core', 'profiles', 'context', 'interactions', 'harness'], modules: ['zod'] },
    provider: { path: 'src/providers', uses: ['contract'], modules: ['@google/adk', '@agentclientprotocol/sdk', 'zod'] },
    nodeLayer: { path: 'src/node', uses: ['contract'], modules: ['@agentclientprotocol/sdk', 'zod', 'node:*'] },
    testkit: { path: 'src/testkit', uses: ['contract', 'core', 'profiles', 'context', 'interactions', 'orchestration', 'harness', 'provider'], modules: ['zod'] },
  },
  entries: { node: { path: 'src/node.ts', uses: ['nodeLayer'] }, index: { path: 'src/index.ts', uses: ['contract', 'core', 'profiles', 'context', 'interactions', 'orchestration', 'harness'] } },
});
