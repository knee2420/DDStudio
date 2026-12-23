import { bookTests } from 'dev-book/vitest';

export default bookTests({
  // 늦게 불러오는 엔진이라 미리 묶지 않으면 첫 실행 도중 화면이 다시 로드된다
  optimizeDeps: ['@embedpdf/core', '@embedpdf/engine', ...['interaction', 'render', 'runtime', 'selection', 'stage'].map((name) => `@embedpdf/react/${name}`)],
});
