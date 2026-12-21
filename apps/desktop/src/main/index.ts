import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import product from '../../../../product.json';

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: product.nameLong,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
    },
  });

  // 창 제목은 product.json에서만 정한다. 화면(HTML)의 제목이 덮어쓰지 못하게 막는다.
  win.on('page-title-updated', (event) => event.preventDefault());

  // 개발 중에는 electron-vite가 띄운 개발 서버를, 빌드 후에는 빌드된 파일을 연다.
  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

void app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// macOS: 창이 모두 닫힌 뒤 Dock 아이콘을 누르면 창을 다시 연다.
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
