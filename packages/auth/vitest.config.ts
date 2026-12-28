import { bookTests } from 'dev-book/vitest';
import { loginSandboxApi } from './dev/loginSandboxApi';

export default bookTests({ plugins: () => [loginSandboxApi()] });
