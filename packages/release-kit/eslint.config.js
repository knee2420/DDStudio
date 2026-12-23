import { packageBoundaries } from 'dev-book/eslint';

// kit 규약: build와 update는 서로 모르고, 하나만 가져다 쓸 수 있다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    build: { path: 'src/build', modules: ['electron-builder'] },
    updateCore: { path: 'src/update/core' },
    updateAdapter: { path: 'src/update/adapter', uses: ['updateCore'], modules: ['electron-updater'] },
  },
  entries: {
    update: { path: 'src/update/index.ts', uses: ['updateCore'] },
    updateElectron: { path: 'src/update/electron.ts', uses: ['updateAdapter'] },
  },
});
