import * as Comlink from 'comlink';
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs';
import { parentPort } from 'node:worker_threads';

let total = 0;
Comlink.expose(
  {
    add: (value) => (total += value),
    async count(steps, onStep) {
      for (let i = 1; i <= steps; i++) await onStep(i);
      return '끝';
    },
  },
  nodeEndpoint(parentPort),
);
