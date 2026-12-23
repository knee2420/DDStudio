import { bookTests } from 'dev-book/vitest';
import { checkpointApi } from './dev/checkpointApi';

// 화면 테스트도 실제 디스크 저장소를 쓴다. 실행마다 새 임시 폴더라 .sandbox를 건드리지 않는다
export default bookTests({ plugins: () => [checkpointApi()] });
