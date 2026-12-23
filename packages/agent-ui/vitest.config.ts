import { bookTests } from 'dev-book/vitest';

export default bookTests({ optimizeDeps: ['@assistant-ui/react', '@assistant-ui/react-streamdown', '@streamdown/cjk'] });
