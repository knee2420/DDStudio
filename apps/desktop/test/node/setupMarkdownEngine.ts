import { ensureMarkdownEngine } from '../../src/editor/common/markdownEngine';

// 테스트 환경에서도 실제 editor-blocknote 헤드리스 엔진이 항상 연결되어 있게 준비한다
await ensureMarkdownEngine();
