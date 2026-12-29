import { app, dialog, Menu } from 'electron';
import { join } from 'node:path';
import type { LocalStore } from 'local-store/node';
import { setUnexpectedErrorHandler } from '../../base/common/event';
import { DisposableStore } from '../../base/common/lifecycle';
import { IDocumentCaptureService } from '../../platform/capture/common/capture';
import { DocumentCaptureMainService } from '../../platform/capture/electron-main/captureMainService';
import { IEnvironmentService } from '../../platform/environment/common/environment';
import { EnvironmentService } from '../../platform/environment/node/environmentService';
import { IEntitlementHostService } from '../../platform/entitlement/common/entitlement';
import { IDocumentPrinter } from '../../platform/export/common/documentPrinter';
import { DocumentPrinterMainService } from '../../platform/export/electron-main/documentPrinterMainService';
import { IFileHostService } from '../../platform/files/node/fileService';
import { hostContributions } from '../../platform/instantiation/common/contributions';
import { getSingletonServices } from '../../platform/instantiation/common/extensions';
import { InstantiationService } from '../../platform/instantiation/common/instantiation';
import { IAgentRelay, IWindowChannel } from '../../platform/ipc/common/channels';
import { IpcMainService } from '../../platform/ipc/electron-main/ipcMainService';
import { IJobHostService } from '../../platform/jobs/common/jobs';
import { LifecycleMainService } from '../../platform/lifecycle/electron-main/lifecycleMainService';
import { ILogService } from '../../platform/log/common/log';
import { FileLogService } from '../../platform/log/node/logService';
import { INativeHost } from '../../platform/native/common/nativeHost';
import { NativeHostMainService } from '../../platform/native/electron-main/nativeHostMainService';
import { appUrl, serveApp, serveWorkspaceFiles } from '../../platform/protocol/electron-main/protocolMainService';
import { ISecretStorage } from '../../platform/secrets/common/secrets';
import { SecretStorageMainService } from '../../platform/secrets/electron-main/secretStorageMainService';
import { IDatabase } from '../../platform/storage/common/storage';
import { openDatabase } from '../../platform/storage/node/databaseService';
import { setStorageTelemetry } from '../../platform/storage/node/recordStore';
import { APP_FLOW, AppendTelemetry, AppShown, CaptureCpuProfile, createIpcMeter, DumpTelemetry, GetProcessSnapshot, ITelemetryService, NoTelemetry } from '../../platform/telemetry/common/telemetry';
import type { TelemetryHost } from '../../platform/telemetry/node/telemetryHostService';
import { IUtilityProcess } from '../../platform/utilityProcess/node/utilityProcess';
import { UtilityProcessMainService } from '../../platform/utilityProcess/electron-main/utilityProcessMainService';
import { WindowsMainService } from '../../platform/windows/electron-main/windowsMainService';
import '../../sessions/sessions.host.main';

/** 서비스를 만들고, 기능을 켜고, 창을 연다 */
export class Application {
  private readonly store = new DisposableStore();
  private database: LocalStore | undefined;
  private windows: WindowsMainService | undefined;
  private telemetryHost: TelemetryHost | undefined;

  async start(): Promise<void> {
    const environment = new EnvironmentService(app.getPath('userData'), process.argv, process.env, app.isPackaged);
    const log = new FileLogService(environment.logPath);
    const startedAt = Date.now();
    const telemetry = await this.startTelemetry(environment.telemetryPath);
    setStorageTelemetry(telemetry);
    const unexpected = (error: unknown) => {
      log.error('받는 곳이 없는 실패', error);
      telemetry.log.error('받는 곳이 없는 실패', error);
    };
    setUnexpectedErrorHandler(unexpected);
    process.on('unhandledRejection', unexpected);

    // 앱 켜기는 프로그램이 뜬 때부터 쓸 수 있는 화면이 보일 때까지다. 끝은 화면이 알려 준다
    const processAt = process.getCreationTime() ?? startedAt;
    const opening = telemetry.flows.begin(APP_FLOW, 'app.open', { at: processAt });
    opening.start('app.boot', { at: processAt }).end();

    try {
      this.database = await opening.measure('app.database', () => openDatabase(environment));
    } catch (error) {
      log.error('DB를 열지 못했습니다', error);
      telemetry.flows.fail(APP_FLOW, error);
      await this.telemetryHost?.dispose();
      if (!environment.headless) dialog.showErrorBox('앱을 열지 못했습니다', `자료를 담은 파일을 열지 못했습니다.\n${(error as Error).message}\n\n기록: ${environment.logPath}`);
      app.exit(1);
      return;
    }

    // 개발 중에는 electron-vite가 띄운 개발 서버를, 빌드 후에는 빌드된 파일을 연다
    const devServer = process.env['ELECTRON_RENDERER_URL'];
    const pageUrl = (page: string) => (devServer ? `${devServer}/${page}` : appUrl(page));

    const ipc = this.store.add(new IpcMainService(createIpcMeter(telemetry)));
    ipc.on(AppendTelemetry, ({ records }) => this.telemetryHost?.receive(records));
    ipc.on(AppShown, () => telemetry.flows.finish(APP_FLOW));
    ipc.handle(DumpTelemetry, async ({ reason, rendererBundle }) => {
      if (!this.telemetryHost) return { path: '', bytes: 0, incidents: 0 };
      return this.telemetryHost.dump(reason, rendererBundle);
    });
    ipc.handle(CaptureCpuProfile, async ({ durationMs }) => {
      if (!this.telemetryHost) return { path: '', durationMs: 0, bytes: 0 };
      return this.telemetryHost.captureProfile(durationMs);
    });
    ipc.handle(GetProcessSnapshot, () => {
      if (!this.telemetryHost) return { processes: [], mainHeapMB: 0, mainRssMB: 0, recentIncidents: 0 };
      return this.telemetryHost.processSnapshot();
    });
    const preparing = opening.start('app.services');
    const services = this.store.add(
      new InstantiationService(getSingletonServices(), [
        [IEnvironmentService, environment],
        [ILogService, log],
        [ITelemetryService, telemetry],
        [IDatabase, this.database],
        [IWindowChannel, ipc],
        [IAgentRelay, ipc.agentRelay],
        [INativeHost, new NativeHostMainService()],
        [ISecretStorage, new SecretStorageMainService(environment.secretsPath, log)],
        [IDocumentCaptureService, this.store.add(new DocumentCaptureMainService(pageUrl('capture/capture.html')))],
        [IDocumentPrinter, new DocumentPrinterMainService()],
        [IUtilityProcess, new UtilityProcessMainService(__dirname)],
      ]),
    );
    this.store.add(hostContributions.start(services));
    // 기능이 모두 켜진 뒤에, 지난번에 하다 만 일을 이어 한다
    services.get(IJobHostService).start();

    serveApp(join(__dirname, '../renderer'));
    serveWorkspaceFiles(services.get(IFileHostService));
    // 편집하기 단축키(복사, 붙여넣기)는 맥에서 메뉴가 있어야 듣는다
    if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));

    preparing.end();
    this.windows = this.store.add(
      new WindowsMainService(
        { url: pageUrl('workbench/workbench.html'), preload: join(__dirname, '../preload/preload.js') },
        ipc,
        this.store.add(new LifecycleMainService(ipc)),
        environment,
        log,
        telemetry,
        () => services.get(IEntitlementHostService).has('webViewer'),
      ),
    );
    this.windows.open();
  }

  /** 개발 중이거나 `--telemetry`로 켰을 때만 재는 도구를 불러온다. 아니면 재지 않고, 켜는 시간도 늘지 않는다 */
  private async startTelemetry(folder: string | null): Promise<ITelemetryService> {
    if (folder === null) return new NoTelemetry();
    const { createTelemetryHost } = await import('../../platform/telemetry/node/telemetryHostService');
    this.telemetryHost = createTelemetryHost({
      folder,
      attributes: { commit: process.env.DDSTUDIO_COMMIT ?? 'unknown', run: Date.now().toString(36), build: process.env['ELECTRON_RENDERER_URL'] ? 'dev' : 'built' },
      readProcesses: () =>
        app.getAppMetrics().map((metric) => ({
          type: metric.type,
          pid: metric.pid,
          cpuPercent: metric.cpu.percentCPUUsage,
          memoryMB: metric.memory.workingSetSize / 1024,
        })),
      processSampleMs: 5000,
    });
    return this.telemetryHost.service;
  }

  focus(): void {
    this.windows?.open();
  }

  async dispose(): Promise<void> {
    this.store.dispose();
    await this.database?.close();
    await this.telemetryHost?.dispose();
  }
}
