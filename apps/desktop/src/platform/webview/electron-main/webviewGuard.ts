import type { WebContents } from 'electron';

/** 앱 안의 웹 칸이 쓰는 저장소. 앱의 것과 섞이지 않는다 */
export const WEB_PARTITION = 'persist:web';
const isWeb = (url: string): boolean => /^https?:\/\//i.test(url);

/** 웹 칸은 웹 주소만 열고, 앱의 문(preload)과 Node를 갖지 못한다 */
export function guardWebviews(host: WebContents, isAllowed: () => boolean): void {
  host.on('will-attach-webview', (event, preferences, params) => {
    delete preferences.preload;
    Object.assign(preferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webviewTag: false });
    if (!isAllowed() || params['partition'] !== WEB_PARTITION || !isWeb(params['src'] ?? '')) event.preventDefault();
  });
  host.on('did-attach-webview', (_, web) => {
    // 새 창은 띄우지 않고 그 자리에서 연다
    web.setWindowOpenHandler(({ url }) => {
      if (isWeb(url)) void web.loadURL(url).catch(() => undefined);
      return { action: 'deny' };
    });
    web.on('will-navigate', (event) => !isWeb(event.url) && event.preventDefault());
    web.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
    web.session.removeAllListeners('will-download');
    web.session.on('will-download', (event) => event.preventDefault());
  });
}
