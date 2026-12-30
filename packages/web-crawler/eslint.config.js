import { packageBoundaries } from 'dev-book/eslint';

// core와 page는 Node도 Electron도 모른다. 요청과 화면 그리기는 net과 electron이 맡는다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    core: { path: 'src/core', uses: ['page'] },
    page: { path: 'src/page', uses: ['core'], modules: ['defuddle', '@mozilla/readability', 'linkedom', 'robots-parser', 'turndown'] },
    net: { path: 'src/net', uses: ['core'], modules: ['node:*'] },
    window: { path: 'src/electron', uses: ['core', 'net'], modules: ['electron'] },
    testkit: { path: 'src/testkit', uses: ['core', 'net', 'window'], modules: ['node:*', 'electron', 'birpc', 'vite'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['core', 'page'] },
    node: { path: 'src/node.ts', uses: ['net'] },
    electron: { path: 'src/electron.ts', uses: ['window'] },
  },
});
