import { bookTests } from 'dev-book/vitest';
import { harnessApi } from './dev/harnessApi';

export default bookTests({ plugins: () => [harnessApi()] });
