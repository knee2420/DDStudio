import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 개발 중인 앱이라고 화면에 알리는, 창 주소의 이름표 */
export const DEVELOPMENT_PARAM = 'development';

/** 앱의 보관 폴더. 작업 폴더의 파일은 여기 없다 */
export const IEnvironmentService = createServiceIdentifier<IEnvironmentService>('environmentService');
export interface IEnvironmentService {
  readonly databasePath: string;
  /** 작업 폴더마다의 색인. 지워도 다시 만든다 */
  readonly indexesPath: string;
  readonly backupsPath: string;
  readonly logPath: string;
  /** 잰 것을 남길 폴더. null이면 재지 않는다. 개발 중이거나 `--telemetry`로 켰을 때만 있다 */
  readonly telemetryPath: string | null;
  /** 에이전트와 오간 원문을 남길 폴더. 재는 때와 같을 때만 있다. 문서의 글이 들어 있다 */
  readonly agentTracePath: string | null;
  readonly snapshotsPath: string;
  readonly sourcesPath: string;
  readonly imagesPath: string;
  /** 작업 폴더 전체의 커밋 */
  readonly versionsPath: string;
  /** 문서 하나하나의 버전 */
  readonly documentVersionsPath: string;
  /** 잠근 키 */
  readonly secretsPath: string;
  /** 다른 에이전트를 띄울 빈 폴더 */
  readonly agentWorkPath: string;
  /** 켤 때 함께 열 폴더 */
  readonly folderToOpen: string | null;
  /** 창을 보이지 않고 돈다. 시험에서만 쓴다 */
  readonly headless: boolean;
  /** 에이전트를 돌리는 쪽을 켤 때 정한다. 시험과 개발에만 쓴다. null이면 사람이 고른 연결로 돈다 */
  readonly agentProvider: string | null;
  /** 묶어서 나간 앱이 아닌지. 개발용 계정은 이때만 있다 */
  readonly isDevelopment: boolean;
  /** 켤 때 들어갈 개발용 계정. 시험과 개발에만 쓴다 */
  readonly devPlan: string | null;
  /** 학술 검색을 대신 받을 곳. 시험에만 쓴다. null이면 진짜 주소로 */
  readonly scholarOrigin: string | null;
  /** 안쪽 주소지만 크롤러가 읽어도 되는 곳. 시험에만 쓴다 */
  readonly webOrigins: readonly string[];
}
