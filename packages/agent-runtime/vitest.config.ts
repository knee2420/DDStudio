import { bookTests } from 'dev-book/vitest';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { runtimeSandboxApi } from './dev/sandboxApi';

/** vitest가 이 모듈만은 묶지 않고 남긴다. telemetry가 가진 것이라 여기서는 찾지 못하므로 어디에 있는지 알려 준다 */
const telemetryDependency = (): Plugin => ({
  name: 'telemetry-dependency',
  config: () => ({ resolve: { alias: { '@opentelemetry/api': fileURLToPath(import.meta.resolve('@opentelemetry/api', import.meta.resolve('telemetry'))) } } }),
});

export default bookTests({ plugins: () => [runtimeSandboxApi(), telemetryDependency()] });
