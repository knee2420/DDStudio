import { packageBoundaries } from 'dev-book/eslint';

// contract는 메모의 모양과 앱이 채울 것, core는 순수한 규칙. React를 아는 것은 ui뿐이다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract', modules: ['zod', 'contracts'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['contracts'] },
    ui: { path: 'src/ui', uses: ['contract', 'core'], modules: ['react', 'contracts', 'design-kit/**', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['contract', 'core'] },
    react: { path: 'src/react.ts', uses: ['contract', 'ui'] },
  },
});
