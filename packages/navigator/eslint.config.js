import { packageBoundaries } from 'dev-book/eslint';

// core는 React도 파일도 모른다. 파일을 아는 것은 adapters, 화면 라이브러리를 아는 것은 ui뿐이다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    adapters: { path: 'src/adapters', uses: ['core', 'locales'] },
    kit: { path: 'src/testkit', uses: ['core'] },
    ui: {
      path: 'src/ui',
      uses: ['core', 'locales'],
      modules: ['react', '@base-ui/react', '@headless-tree/core', '@headless-tree/react', '@tanstack/react-virtual', 'design-kit', 'lucide-react'],
    },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core'] },
    react: { path: 'src/react.ts', uses: ['core', 'ui'] },
    files: { path: 'src/files.ts', uses: ['adapters'] },
  },
});
