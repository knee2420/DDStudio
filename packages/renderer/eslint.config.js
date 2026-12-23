import { packageBoundaries } from 'dev-book/eslint';

// core는 provider를 모르고, provider끼리도 서로 모른다. EmbedPDF는 providers/pdf에만 있다.
export default packageBoundaries({
  root: import.meta.dirname,
  separate: ['provider'],
  layers: {
    contract: { path: 'src/contract' },
    core: { path: 'src/core', uses: ['contract'] },
    parts: { path: 'src/parts', uses: ['contract', 'locales'], modules: ['react'] },
    provider: { path: 'src/providers', uses: ['contract', 'core', 'parts'], modules: ['react', '@embedpdf/*', 'design-kit', 'lucide-react', 'zod'] },
    ui: { path: 'src/ui', uses: ['contract', 'core', 'parts'], modules: ['react', 'design-kit'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['contract', 'core'] },
    react: { path: 'src/react.ts', uses: ['provider', 'ui'] },
    node: { path: 'src/node.ts', uses: ['contract', 'provider'], modules: ['@embedpdf/engine'] },
  },
});
