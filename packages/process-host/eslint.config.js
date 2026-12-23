import { packageBoundaries } from 'dev-book/eslint';

// vscode-jsonrpc · Node · Electron은 adapter와 worker만 만난다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core' },
    adapter: { path: 'src/adapter', uses: ['core'], modules: ['vscode-jsonrpc', 'node:*', 'electron'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core'] },
    node: { path: 'src/node.ts', uses: ['adapter'] },
    electron: { path: 'src/electron.ts', uses: ['adapter'] },
    worker: { path: 'src/worker.ts', uses: ['core', 'adapter'], modules: ['vscode-jsonrpc', 'node:*'] },
  },
});
