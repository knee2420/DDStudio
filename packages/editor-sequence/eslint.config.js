import { packageBoundaries } from 'dev-book/eslint';

// core는 글자를 그림으로 읽는 규칙과 고치는 규칙. React를 아는 것은 ui뿐이다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    ui: { path: 'src/ui', uses: ['core'], modules: ['react', 'design-kit', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
  },
});
