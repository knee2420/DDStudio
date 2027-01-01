import { app, dialog, Menu } from 'electron';
import { join } from 'node:path';
import { onUnexpectedError, setUnexpectedErrorHandler } from '../../base/common/event';
import { DisposableStore } from '../../base/common/lifecycle';
import { addToTool } from '../../platform/agentTasks/node/toolTally';
import { IBackgroundTasksHostService } from '../../platform/backgroundTasks/common/backgroundTasks';
import { IDocumentCaptureService } from '../../platform/capture/common/capture';
import { DocumentCaptureMainService } from '../../platform/capture/electron-main/captureMainService';
import { IEnvironmentService } from '../../platform/environment/common/environment';
import { EnvironmentService } from '../../platform/environment/node/environmentService';
import { IRequestPipeline } from '../../platform/pipeline/common/requestPipeline';
import { IDocumentPrinter } from '../../platform/export/common/documentPrinter';
import { DocumentPrinterMainService } from '../../platform/export/electron-main/documentPrinterMainService';
import { IFileHostService } from '../../platform/files/node/fileService';
import { hostContributions } from '../../platform/instantiation/common/contributions';
import { getSingletonServices } from '../../platform/instantiation/common/extensions';
import { InstantiationService } from '../../platform/instantiation/common/instantiation';
import { IAgentRelay, IWindowChannel } from '../../platform/ipc/common/channels';
import { IpcMainService } from '../../platform/ipc/electron-main/ipcMainService';
import { LifecycleMainService } from '../../platform/lifecycle/electron-main/lifecycleMainService';
import { ILogService } from '../../platform/log/common/log';
import { fromErrorText, ReportWindowError } from '../../platform/log/common/windowErrors';
import { FileLogService } from '../../platform/log/node/logService';
import { INativeHost } from '../../platform/native/common/nativeHost';
import { NativeHostMainService } from '../../platform/native/electron-main/nativeHostMainService';
import { appUrl, serveApp, serveWorkspaceFiles } from '../../platform/protocol/electron-main/protocolMainService';
import { ISecretStorage } from '../../platform/secrets/common/secrets';
import { SecretStorageMainService } from '../../platform/secrets/electron-main/secretStorageMainService';
import { IDatabase } from '../../platform/storage/common/storage';
import type { AppStore } from '../../platform/storage/common/storage';
import { openDatabase } from '../../platform/storage/node/databaseService';
import { measureRecords } from '../../platform/storage/node/measuredRecords';
import { APP_FLOW, AppendTelemetry, AppShown, CaptureCpuProfile, createIpcMeter, GetDiagnostics, ITelemetryService, NoTelemetry, SaveCapture } from '../../platform/telemetry/common/telemetry';
import { IResourceProbe } from '../../platform/telemetry/common/resources';
import { countHiddenPages, readAppProcesses } from '../../platform/telemetry/electron-main/appProcesses';
import type { TelemetryHost } from '../../platform/telemetry/node/telemetryHostService';
import { IUtilityProcess } from '../../platform/utilityProcess/node/utilityProcess';
import { UtilityProcessMainService } from '../../platform/utilityProcess/electron-main/utilityProcessMainService';
import { IWebEngine } from '../../platform/webCrawler/common/webCrawler';
import { WebEngineMainService } from '../../platform/webCrawler/electron-main/webEngineMainService';
import { WindowsMainService } from '../../platform/windows/electron-main/windowsMainService';
import '../../sessions/sessions.host.main';

/** 서비스를 만들고, 기능을 켜고, 창을 연다 */
export class Application {
  private readonly store = new DisposableStore();
  private database: AppStore | undefined;
  private windows: WindowsMainService | undefined;
  private telemetryHost: TelemetryHost | undefined;
  private backgroundTasks: IBackgroundTasksHostService | undefined;

  async start(): Promise<void> {
    const environment = new EnvironmentService(app.getPath('userData'), process.argv, process.env, app.isPackaged);
    const log = new FileLogService(environment.logPath);
    const startedAt = Date.now();
    const telemetry = await this.startTelemetry(environment.telemetryPath);
    const unexpected = (error: unknown) => {
      log.error('받는 곳이 없는 실패', error);
      telemetry.log.error('받는 곳이 없는 실패', error);
    };
    setUnexpectedErrorHandler(unexpected);
    process.on('unhandledRejection', unexpected);
    // 적기만 한다. 그 뒤에 어떻게 할지는 Electron이 하던 대로다
    process.on('uncaughtExceptionMonitor', (error) => log.error('본체가 받지 못한 오류', error));
    app.on('child-process-gone', (_, { type, name, reason, exitCode }) => {
      if (reason === 'clean-exit') return;
      const what = `${name ?? type} 프로세스가 끝났습니다: ${reason} (${exitCode})`;
      // 우리가 멈춘 것도 killed로 온다
      if (reason === 'killed') return log.info(what);
      log.error(what);
      telemetry.log.error('프로세스가 갑자기 끝났습니다', undefined, { type, reason, exit_code: exitCode });
    });
    log.info(`켰습니다: ${app.getVersion()} (${process.env.DDSTUDIO_COMMIT ?? 'unknown'}), ${process.platform} ${process.getSystemVersion()}, Electron ${process.versions.electron}`);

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

    const ipc = this.store.add(new IpcMainService(
      // 창은 서비스가 모두 선 뒤에 열린다
      { run: (ask, work, options) => services.get(IRequestPipeline).run({ ...ask, from: 'window' }, work, options) },
      createIpcMeter(telemetry),
    ));
    ipc.on(AppendTelemetry, ({ records }) => this.telemetryHost?.receive(records));
    // 재고 있으면 telemetry에는 화면이 스스로 남긴다
    ipc.on(ReportWindowError, ({ error }) => log.error('화면에서 받는 곳이 없는 실패', fromErrorText(error)));
    ipc.on(AppShown, () => telemetry.flows.finish(APP_FLOW));
    ipc.handle(SaveCapture, async ({ reason }) => ({ capture: (await this.telemetryHost?.capture(reason)) ?? null }));
    ipc.handle(CaptureCpuProfile, async ({ durationMs }) => ({ capture: (await this.telemetryHost?.captureCpu(durationMs)) ?? null }));
    ipc.handle(GetDiagnostics, () => ({ diagnostics: this.telemetryHost?.diagnostics() ?? null }));
    const preparing = opening.start('app.services');
    const services: InstantiationService = this.store.add(
      new InstantiationService(getSingletonServices(), [
        [IEnvironmentService, environment],
        [ILogService, log],
        [ITelemetryService, telemetry],
        ...(this.telemetryHost ? ([[IResourceProbe, this.telemetryHost.resources]] as const) : []),
        [IDatabase, measureRecords(this.database, telemetry)],
        [IWindowChannel, ipc],
        [IAgentRelay, ipc.agentRelay],
        [INativeHost, new NativeHostMainService()],
        [ISecretStorage, new SecretStorageMainService(environment.secretsPath, log)],
        [IDocumentCaptureService, this.store.add(new DocumentCaptureMainService(pageUrl('capture/capture.html')))],
        [IDocumentPrinter, new DocumentPrinterMainService()],
        [IWebEngine, new WebEngineMainService(environment.webOrigins, environment.headless, telemetry.enabled ? (step, ms) => addToTool({ [`page_${step}_ms`]: ms }) : undefined)],
        [IUtilityProcess, new UtilityProcessMainService(__dirname)],
      ]),
    );
    this.store.add(hostContributions.start(services));
    // 기능이 모두 켜진 뒤에, 지난번에 하다 만 일을 이어 한다
    this.backgroundTasks = services.get(IBackgroundTasksHostService);
    void this.backgroundTasks.start().catch(onUnexpectedError);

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
        () => services.get(IRequestPipeline).allows('webViewer'),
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
      readProcesses: readAppProcesses,
      countPages: countHiddenPages,
    });
    return this.telemetryHost.service;
  }

  focus(): void {
    this.windows?.open();
  }

  async dispose(): Promise<void> {
    // 하던 것을 멈추고 어디까지 했는지 적은 뒤에 DB를 닫는다
    await this.backgroundTasks?.close().catch(onUnexpectedError);
    this.store.dispose();
    await this.database?.close();
    await this.telemetryHost?.dispose();
  }
}
