import { bookTests } from 'dev-book/vitest';

export default bookTests({ optimizeDeps: ['version-control > @pierre/diffs', 'version-control > @pierre/diffs/react', 'version-control > diff', 'version-control > node-diff3', 'version-control > yaml', 'design-kit > @base-ui/react/checkbox', 'design-kit > @base-ui/react/checkbox-group'] });
