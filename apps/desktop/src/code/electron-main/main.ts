import { app } from 'electron';
import { resolve } from 'node:path';
import { registerSchemes } from '../../platform/protocol/electron-main/protocolMainService';
import { product } from '../../platform/product/common/product';
import { Application } from './app';

app.setName(product.nameLong);
// 시험은 보관 폴더를 따로 써서 실제 자료를 건드리지 않는다
const userData = app.commandLine.getSwitchValue('user-data-dir');
if (userData) app.setPath('userData', resolve(userData));
registerSchemes();

// 같은 DB를 두 앱이 함께 쓰지 않게, 두 번째는 첫 번째 창을 앞으로 가져오고 끝난다
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const application = new Application();
  app.on('second-instance', () => application.focus());
  app.on('activate', () => application.focus());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  let disposed = false;
  app.on('will-quit', (event) => {
    if (disposed) return;
    event.preventDefault();
    disposed = true;
    void application.dispose().finally(() => app.quit());
  });
  void app.whenReady().then(() => application.start());
}
