import { app, dialog, Menu } from 'electron';
import { join } from 'node:path';
import type { LocalStore } from 'local-store/node';
import { setUnexpectedErrorHandler } from '../../base/common/event';
import { DisposableStore } from '../../base/common/lifecycle';
import { IDocumentCaptureService } from '../../platform/capture/common/capture';
import { DocumentCaptureMainService } from '../../platform/capture/electron-main/captureMainService';
import { IEnvironmentService } from '../../platform/environment/common/environment';
import { EnvironmentService } from '../../platform/environment/node/environmentService';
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
import { IDatabase } from '../../platform/storage/common/storage';
import { openDatabase } from '../../platform/storage/node/databaseService';
import { IUtilityProcess } from '../../platform/utilityProcess/node/utilityProcess';
import { UtilityProcessMainService } from '../../platform/utilityProcess/electron-main/utilityProcessMainService';
import { WindowsMainService } from '../../platform/windows/electron-main/windowsMainService';
import '../../sessions/sessions.host.main';

/** 서비스를 만들고, 기능을 켜고, 창을 연다 */
export class Application {
  private readonly store = new DisposableStore();
  private database: LocalStore | undefined;
  private windows: WindowsMainService | undefined;

  async start(): Promise<void> {
    const environment = new EnvironmentService(app.getPath('userData'), process.argv, process.env);
    const log = new FileLogService(environment.logPath);
    setUnexpectedErrorHandler((error) => log.error('받는 곳이 없는 실패', error));
    process.on('unhandledRejection', (error) => log.error('받는 곳이 없는 실패', error));

    try {
      this.database = await openDatabase(environment);
    } catch (error) {
      log.error('DB를 열지 못했습니다', error);
      if (!environment.headless) dialog.showErrorBox('앱을 열지 못했습니다', `자료를 담은 파일을 열지 못했습니다.\n${(error as Error).message}\n\n기록: ${environment.logPath}`);
      app.exit(1);
      return;
    }

    // 개발 중에는 electron-vite가 띄운 개발 서버를, 빌드 후에는 빌드된 파일을 연다
    const devServer = process.env['ELECTRON_RENDERER_URL'];
    const pageUrl = (page: string) => (devServer ? `${devServer}/${page}` : appUrl(page));

    const ipc = this.store.add(new IpcMainService());
    const services = this.store.add(
      new InstantiationService(getSingletonServices(), [
        [IEnvironmentService, environment],
        [ILogService, log],
        [IDatabase, this.database],
        [IWindowChannel, ipc],
        [IAgentRelay, ipc.agentRelay],
        [INativeHost, new NativeHostMainService()],
        [IDocumentCaptureService, this.store.add(new DocumentCaptureMainService(pageUrl('capture/capture.html')))],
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

    this.windows = this.store.add(
      new WindowsMainService(
        { url: pageUrl('workbench/workbench.html'), preload: join(__dirname, '../preload/preload.js') },
        ipc,
        this.store.add(new LifecycleMainService(ipc)),
        environment,
        log,
      ),
    );
    this.windows.open();
  }

  focus(): void {
    this.windows?.open();
  }

  async dispose(): Promise<void> {
    this.store.dispose();
    await this.database?.close();
  }
}
