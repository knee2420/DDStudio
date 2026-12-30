import { packageBoundaries } from 'dev-book/eslint';

// contract는 메모의 모양과 앱이 채울 것, core는 순수한 규칙. React를 아는 것은 ui뿐이고, 앱의 데이터 모양은 dev에서만 이어 붙인다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
    ui: { path: 'src/ui', uses: ['contract', 'core'], modules: ['react', 'design-kit/**', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['contract', 'core'] },
    react: { path: 'src/react.ts', uses: ['contract', 'ui'] },
  },
});
