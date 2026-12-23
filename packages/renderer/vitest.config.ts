import { bookTests } from 'dev-book/vitest';
import { koreanFont } from './dev/koreanFont';

const PLUGINS = ['annotation', 'form', 'history', 'interaction', 'link', 'page-view', 'render', 'runtime', 'selection', 'stage'];

export default bookTests({
  plugins: () => [koreanFont()],
  // 늦게 불러오는 엔진이라 미리 묶지 않으면 첫 실행 도중 화면이 다시 로드된다
  optimizeDeps: ['@embedpdf/core', '@embedpdf/engine', 'zod', 'lucide-react', ...PLUGINS.map((name) => `@embedpdf/react/${name}`)],
});
