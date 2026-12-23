import type { ProgressInfo } from 'electron-updater';
import electronUpdater from 'electron-updater';
import type { UpdateChannel, UpdatePort } from '../core/types';

export interface ElectronUpdateOptions {
  /** 없으면 설치 파일에 넣은 주소(app-update.yml)를 쓴다 */
  feedUrl?: string;
  channel?: UpdateChannel;
}

/** Electron main에서만 쓴다. 설치된 앱에서만 실제로 확인한다. */
export function createElectronUpdatePort({ feedUrl, channel = 'latest' }: ElectronUpdateOptions = {}): UpdatePort {
  const { autoUpdater } = electronUpdater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  if (feedUrl) autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  autoUpdater.channel = channel;
  autoUpdater.allowPrerelease = channel !== 'latest';
  // channel을 정하면 electron-updater가 낮은 버전 설치를 켠다. 되돌리기는 사람이 새 버전으로 낸다
  autoUpdater.allowDowngrade = false;
  // 실패는 약속으로 받는다. 듣는 곳이 없으면 error 이벤트가 앱을 끈다
  autoUpdater.on('error', () => undefined);

  return {
    async check() {
      const result = await autoUpdater.checkForUpdates();
      return result?.isUpdateAvailable ? { version: result.updateInfo.version } : null;
    },
    async download(onProgress) {
      const report = (progress: ProgressInfo) => onProgress(progress.percent);
      autoUpdater.on('download-progress', report);
      try {
        await autoUpdater.downloadUpdate();
      } finally {
        autoUpdater.off('download-progress', report);
      }
    },
    install: () => autoUpdater.quitAndInstall(),
  };
}
