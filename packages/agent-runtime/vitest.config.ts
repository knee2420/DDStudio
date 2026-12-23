import { bookTests } from 'dev-book/vitest';
import { runtimeSandboxApi } from './dev/sandboxApi';

export default bookTests({ plugins: () => [runtimeSandboxApi()] });
