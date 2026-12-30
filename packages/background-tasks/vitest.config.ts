import { bookTests } from 'dev-book/vitest';
import { tasksSandboxApi } from './dev/sandboxApi';

export default bookTests({ plugins: () => [tasksSandboxApi()] });
