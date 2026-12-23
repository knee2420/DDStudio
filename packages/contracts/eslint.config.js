import { packageBoundaries } from 'dev-book/eslint';

// 계약은 어느 프로세스에서나 쓰므로 zod 말고는 아무것도 가져오지 않는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: { schema: { path: 'src/schema', modules: ['zod'] } },
  entries: { index: { path: 'src/index.ts', uses: ['schema'], modules: ['zod'] } },
});
