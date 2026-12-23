import { packageBoundaries } from 'dev-book/eslint';

// 외부 패키지 · Node · Electron은 adapter와 worker만 만난다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    adapter: { path: 'src/adapter', uses: ['core'], modules: ['vscode-jsonrpc', 'execa', 'piscina', 'pidtree', 'pidusage', 'node:*', 'electron'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core'] },
    node: { path: 'src/node.ts', uses: ['adapter'] },
    electron: { path: 'src/electron.ts', uses: ['adapter'] },
    worker: { path: 'src/worker.ts', uses: ['core', 'adapter'], modules: ['vscode-jsonrpc', 'node:*'] },
  },
});
