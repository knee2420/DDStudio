import { packageBoundaries } from 'dev-book/eslint';

// core는 순수한 편집 규칙, file은 파일 모양, session은 되돌리기와 화면 상태. React를 아는 것은 ui뿐이다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    file: { path: 'src/file', uses: ['core'], modules: ['zod'] },
    session: { path: 'src/session', uses: ['core'], modules: ['zustand/vanilla', 'zustand'] },
    ui: {
      path: 'src/ui',
      uses: ['core', 'session', 'locales'],
      modules: ['react', 'react-dom', 'zustand', '@tanstack/react-virtual', 'design-kit', 'lucide-react'],
    },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core', 'file', 'session'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
  },
});
