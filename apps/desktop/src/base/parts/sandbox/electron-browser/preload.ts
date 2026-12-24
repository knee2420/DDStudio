import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { BRIDGE_NAME, type SandboxBridge } from './globals';

// 화면은 격리되어 있어 다른 층의 파일을 여기로 가져오지 않는다. platform/ipc의 IPC_CHANNEL과 같은 이름이다
const CHANNEL = 'ddstudio:contract';

const bridge: SandboxBridge = {
  send: (envelope) => ipcRenderer.send(CHANNEL, envelope),
  onMessage(listener) {
    const receive = (_: IpcRendererEvent, envelope: unknown) => listener(envelope);
    ipcRenderer.on(CHANNEL, receive);
    return () => void ipcRenderer.off(CHANNEL, receive);
  },
};
contextBridge.exposeInMainWorld(BRIDGE_NAME, bridge);
