import { join, resolve } from 'node:path';
import type { IEnvironmentService } from '../common/environment';

export class EnvironmentService implements IEnvironmentService {
  readonly databasePath: string;
  readonly indexesPath: string;
  readonly backupsPath: string;
  readonly logPath: string;
  readonly telemetryPath: string | null;
  readonly agentTracePath: string | null;
  readonly snapshotsPath: string;
  readonly sourcesPath: string;
  readonly imagesPath: string;
  readonly versionsPath: string;
  readonly documentVersionsPath: string;
  readonly secretsPath: string;
  readonly agentWorkPath: string;
  readonly folderToOpen: string | null;
  readonly headless: boolean;
  readonly agentProvider: string | null;
  readonly isDevelopment: boolean;
  readonly devPlan: string | null;
  readonly scholarOrigin: string | null;
  readonly webOrigins: readonly string[];

  constructor(userDataPath: string, args: readonly string[], env: Readonly<Record<string, string | undefined>>, isPackaged = true) {
    const option = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
    this.databasePath = join(userDataPath, 'store.db');
    this.indexesPath = join(userDataPath, 'index');
    this.backupsPath = join(userDataPath, 'backups');
    this.logPath = join(userDataPath, 'logs', 'main.log');
    this.telemetryPath = args.includes('--telemetry') || env['ELECTRON_RENDERER_URL'] ? join(userDataPath, 'telemetry') : null;
    this.agentTracePath = this.telemetryPath === null ? null : join(userDataPath, 'agent-trace');
    this.snapshotsPath = join(userDataPath, 'snapshots');
    this.sourcesPath = join(userDataPath, 'sources');
    this.imagesPath = join(userDataPath, 'images');
    this.versionsPath = join(userDataPath, 'versions');
    this.documentVersionsPath = join(userDataPath, 'document-versions');
    this.secretsPath = join(userDataPath, 'secrets.json');
    this.agentWorkPath = join(userDataPath, 'agent-work');
    const folder = option('folder');
    this.folderToOpen = folder ? resolve(folder) : null;
    this.headless = args.includes('--headless-window');
    this.agentProvider = option('agent-provider') ?? env['DDSTUDIO_AGENT_PROVIDER'] ?? null;
    this.isDevelopment = !isPackaged;
    // 설치한 앱에서는 켤 때의 말로 요금제를 바꿀 수 없다
    this.devPlan = isPackaged ? null : (option('dev-plan') ?? null);
    this.scholarOrigin = isPackaged ? null : (option('scholar-origin') ?? null);
    this.webOrigins = isPackaged ? [] : (option('web-origins')?.split(',') ?? []);
  }
}
