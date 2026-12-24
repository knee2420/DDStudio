import { createVersionControl } from 'version-control';

/** 견주고 합칠 때만 쓴다. 체크포인트를 남기지 않으므로 저장 폴더가 없다 */
export const versionControl = createVersionControl();

/** 견줄 때만 쓰는 이름. 확장자를 보고 아웃라인으로 다룬다 */
export const PATH = 'sequence.outline';
