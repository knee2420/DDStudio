import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 앱의 보관 폴더. 작업 폴더의 파일은 여기 없다 */
export const IEnvironmentService = createServiceIdentifier<IEnvironmentService>('environmentService');
export interface IEnvironmentService {
  readonly databasePath: string;
  readonly backupsPath: string;
  readonly logPath: string;
  /** 잰 것을 남길 폴더. null이면 재지 않는다. 개발 중이거나 `--telemetry`로 켰을 때만 있다 */
  readonly telemetryPath: string | null;
  readonly snapshotsPath: string;
  readonly sourcesPath: string;
  readonly imagesPath: string;
  /** 저장한 버전 */
  readonly versionsPath: string;
  /** 켤 때 함께 열 폴더 */
  readonly folderToOpen: string | null;
  /** 창을 보이지 않고 돈다. 시험에서만 쓴다 */
  readonly headless: boolean;
  /** 에이전트를 돌리는 쪽의 이름. 비우면 아직 잇지 않은 것 */
  readonly agentProvider: string | null;
}
