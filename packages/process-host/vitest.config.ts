import { bookTests } from 'dev-book/vitest';
import { processSandboxApi } from './dev/sandboxApi';

export default bookTests({ plugins: () => [processSandboxApi()] });
