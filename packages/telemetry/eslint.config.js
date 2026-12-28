import { packageBoundaries } from 'dev-book/eslint';

// 남길 곳(sinks)끼리는 서로 모르고, core는 어디에 남기는지 모른다. 화면과 본체에만 있는 것은 browser와 node만 안다.
export default packageBoundaries({
  root: import.meta.dirname,
  layers: {
    contract: { path: 'src/contract', modules: ['zod'] },
    core: { path: 'src/core', uses: ['contract'], modules: ['@opentelemetry/api', '@opentelemetry/core', '@opentelemetry/sdk-trace'] },
    sinks: { path: 'src/sinks', uses: ['contract', 'core'] },
    agentLayer: { path: 'src/agent', uses: ['contract', 'core'] },
    browserLayer: { path: 'src/browser', uses: ['contract', 'core'], modules: ['web-vitals'] },
    nodeLayer: { path: 'src/node', uses: ['contract', 'core'], modules: ['node:*', '@opentelemetry/api', '@opentelemetry/core', '@opentelemetry/context-async-hooks'] },
    ui: { path: 'src/ui', uses: ['contract', 'core', 'locales'], modules: ['react', 'design-kit'] },
  },
  entries: {
    index: { path: 'src/index.ts', uses: ['contract', 'core', 'sinks'] },
    agent: { path: 'src/agent.ts', uses: ['agentLayer'] },
    browser: { path: 'src/browser.ts', uses: ['browserLayer'] },
    node: { path: 'src/node.ts', uses: ['nodeLayer'] },
    react: { path: 'src/react.ts', uses: ['ui'] },
  },
});
