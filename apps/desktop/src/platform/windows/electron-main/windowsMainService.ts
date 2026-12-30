import { app, BrowserWindow, shell } from 'electron';
import { Disposable } from '../../../base/common/lifecycle';
import { DEVELOPMENT_PARAM, type IEnvironmentService } from '../../environment/common/environment';
import type { IpcMainService } from '../../ipc/electron-main/ipcMainService';
import type { LifecycleMainService } from '../../lifecycle/electron-main/lifecycleMainService';
import type { ILogService } from '../../log/common/log';
import { product } from '../../product/common/product';
import { guardWebviews } from '../../webview/electron-main/webviewGuard';
import { APP_FLOW, TELEMETRY_PARAM, type ITelemetryService } from '../../telemetry/common/telemetry';

export interface WindowOptions {
  /** 화면의 주소 */
  url: string;
  preload: string;
}

/** 앱의 창 하나를 만들고 지킨다 */
export class WindowsMainService extends Disposable {
  private window: BrowserWindow | null = null;

  constructor(
    private readonly options: WindowOptions,
    private readonly ipc: IpcMainService,
    private readonly lifecycle: LifecycleMainService,
    private readonly environment: IEnvironmentService,
    private readonly log: ILogService,
    private readonly telemetry: ITelemetryService,
    private readonly canShowWeb: () => boolean,
  ) {
    super();
  }

  open(): void {
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore();
      if (!this.environment.headless) this.window.show();
      return;
    }
    const showing = this.telemetry.flows.within(APP_FLOW).start('app.window');
    const window = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 640,
      minHeight: 480,
      title: product.nameLong,
      show: false,
      autoHideMenuBar: true,
      webPreferences: { preload: this.options.preload, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, webviewTag: true, backgroundThrottling: !this.environment.headless, offscreen: this.environment.headless },
    });
    this.window = window;
    if (process.platform !== 'darwin') window.removeMenu();
    // 창 제목은 product.json에서만 정한다. 화면(HTML)의 제목이 덮어쓰지 못하게 막는다
    window.on('page-title-updated', (event) => event.preventDefault());
    window.once('ready-to-show', () => {
      showing.end();
      if (!this.environment.headless) window.show();
    });

    // 화면은 우리 앱에만 머문다. 바깥 주소는 컴퓨터의 브라우저가 연다
    const { webContents } = window;
    webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    webContents.on('will-navigate', (event) => event.preventDefault());
    guardWebviews(webContents, this.canShowWeb);
    webContents.on('render-process-gone', (_, details) => {
      this.log.error(`화면이 멈췄습니다: ${details.reason} (${details.exitCode})`);
      this.telemetry.log.error('화면이 갑자기 끝났습니다', undefined, { reason: details.reason, exit_code: details.exitCode });
      if (details.reason !== 'clean-exit') window.reload();
    });
    webContents.on('unresponsive', () => {
      this.log.warn('화면이 답하지 않습니다');
      this.telemetry.log.error('화면이 답하지 않습니다');
    });
    webContents.on('responsive', () => this.log.info('화면이 다시 답합니다'));
    if (!app.isPackaged) webContents.on('before-input-event', (_, { type, key }) => type === 'keyDown' && key === 'F12' && webContents.toggleDevTools());

    const connection = this.ipc.addWindow(webContents);
    const closing = this.lifecycle.guard(window);
    window.on('closed', () => {
      closing.dispose();
      connection.dispose();
      this.window = null;
    });
    window.loadURL(this.pageUrl()).catch((error: unknown) => this.log.error('화면을 열지 못했습니다', error));
  }

  /** 화면이 켜지기 전부터 알아야 하는 것을 주소로 넘긴다. 개발 중인지, 잴지와 앱 켜기의 이음표 */
  private pageUrl(): string {
    const url = new URL(this.options.url);
    if (this.environment.isDevelopment) url.searchParams.set(DEVELOPMENT_PARAM, '1');
    if (this.telemetry.enabled) url.searchParams.set(TELEMETRY_PARAM, this.telemetry.flows.get(APP_FLOW)?.carrier()['traceparent'] ?? '');
    return url.href;
  }
}
