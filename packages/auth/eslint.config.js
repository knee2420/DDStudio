import { packageBoundaries } from 'dev-book/eslint';

// core는 어떤 로그인 방식이 있는지 모르고, 방식끼리도 서로 모른다. Node를 쓰는 것은 src/node뿐이다
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['provider'],
  layers: {
    contract: { path: 'src/contract', modules: ['zod'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['zod'] },
    provider: { path: 'src/providers', uses: ['contract'], modules: ['oauth4webapi'] },
    nodeLayer: { path: 'src/node', uses: ['contract'], modules: ['node:*'] },
    testkit: { path: 'src/testkit', uses: ['contract'] },
  },
  entries: { node: { path: 'src/node.ts', uses: ['nodeLayer'] }, index: { path: 'src/index.ts', uses: ['contract', 'core'] } },
});
