import { packageBoundaries } from 'dev-book/eslint';

// headless는 화면을 모른다. assistant-ui는 0.x라 자주 바뀌므로 ui 안에만 둔다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    headless: { path: 'src/headless' },
    ui: { path: 'src/ui', uses: ['headless', 'locales'], modules: ['react', '@assistant-ui/react', '@assistant-ui/react-streamdown', '@streamdown/cjk', 'design-kit', 'lucide-react'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['headless'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
  },
});
