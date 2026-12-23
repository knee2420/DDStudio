/** 호스트와 하위 프로세스가 함께 아는 약속된 메서드 이름 */
export const PING = 'host/ping';
export const SHUTDOWN = 'host/shutdown';
/** Electron utilityProcess에 통신 포트를 넘길 때 쓰는 첫 메시지 */
export const PORT_HANDSHAKE = 'process-host/port';
